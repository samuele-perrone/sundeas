import { unstable_cache } from "next/cache";
import { z } from "zod";
import { askChecked } from "@/lib/ai";
import { getConstituentNews } from "@/lib/etf-constituents";
import { ETF_CATALOG } from "@/lib/etf-catalog";
import { dropSentencesWith } from "@/lib/figure-check";
import { fetchCompanyNews, fetchMarketNews, type CompanyResearch } from "@/lib/finnhub";
import { getCompanyResearch } from "@/lib/research/research-cache";
import type { NewsArticle } from "@/lib/market-data";
import { exchangeFor } from "@/lib/market-hours";
import { analyze, type Analysis } from "@/lib/technical/analysis";
import type { Candle } from "@/lib/technical/indicators";
import { dipCheck, type DipResult } from "@/lib/research/dip";
import { fromNewsTone, toNewsTone, trendSignal, type Signal } from "@/lib/research/signals";
import { getCandles } from "@/lib/technical/candles";

/**
 * The "Sundeas read" on the Charts page: "is this dip worth buying?" for one ticker.
 * The verdict comes from the deterministic checklist in ./dip.ts (dropped a lot? stopped falling?
 * good news? business growing? pros agree?). Opus 5.5 only reads the news: its overall tone, the
 * stories that matter (referenced by id, so no invented stories or links) and a plain-English
 * explanation, with every figure checked against the data. Cached per ticker per day.
 */

export interface ReadDriver {
  headline: string;
  url: string;
  source: string;
  publishedAt: string;
  impact: "positive" | "negative" | "mixed";
  why: string;
}

export interface TickerRead {
  dip: DipResult;
  newsTone: "positive" | "negative" | "mixed" | "none";
  /** The two signals shown at the top: news (from the morning read when there is one) and price trend. */
  signals: { news: Signal; trend: Signal; trendReason: string };
  summary: string;
  drivers: ReadDriver[];
  upside: string;
  risks: string;
  watch: string;
  research: CompanyResearch | null;
  newsCount: number;
  generatedAt: string;
}

const ReadSchema = z.object({
  newsTone: z.enum(["positive", "negative", "mixed", "none"]),
  summary: z.string(),
  drivers: z.array(z.object({ newsId: z.number().int(), impact: z.enum(["positive", "negative", "mixed"]), why: z.string() })),
  upside: z.string(),
  risks: z.string(),
  watch: z.string(),
});

const TURN_UP = new Set(["downtrend-break", "macd-up", "20d-high", "ma-up"]);
const BREAK_DOWN = new Set(["uptrend-break", "20d-low", "ma-down"]);
function chartFlags(a: Analysis | null) {
  if (!a) return { up: false, down: false };
  const confirmed = (id: string) => a.findings.some((f) => f.id === id && f.label.includes("(confirmed)"));
  return {
    up: a.findings.some((f) => TURN_UP.has(f.id)) || confirmed("inverse-hs") || confirmed("double-bottom"),
    down: a.findings.some((f) => BREAK_DOWN.has(f.id)) || confirmed("hs") || confirmed("double-top"),
  };
}

const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);

/** Recent news for the ticker: company feed (US), the fund's top companies (London ETFs), and market-wide stories naming it. */
async function newsFor(display: string, raw: string, companyName: string | null): Promise<NewsArticle[]> {
  const london = exchangeFor(raw)?.id === "LSE";
  const own = london
    ? ((await getConstituentNews(display, ago(7), ago(0))) ?? [])
    : await fetchCompanyNews(display, ago(7), ago(0), true);
  const market = await fetchMarketNews();
  const name = companyName?.split(/[ ,]/)[0];
  const etfPattern = ETF_CATALOG[display] ? new RegExp(`\\b(?:${ETF_CATALOG[display].news})\\b`, "i") : null;
  const mentions = market.filter(
    (n) => (name && name.length > 2 && new RegExp(`\\b${name}\\b`, "i").test(n.headline)) || (etfPattern && etfPattern.test(n.headline))
  );
  const seen = new Set<string>();
  return [...mentions, ...own]
    .filter((n) => n.headline && !seen.has(n.url) && seen.add(n.url))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, 25);
}

function researchBlock(r: CompanyResearch | null): string {
  if (!r) return "No company data available (non-US listing or fund).";
  const lines: string[] = [];
  if (r.profile) lines.push(`Company: ${r.profile.name} (${r.profile.industry}, ${r.profile.exchange})`);
  for (const a of r.analysts.slice(0, 2))
    lines.push(`Analyst ratings ${a.period}: strong buy ${a.strongBuy}, buy ${a.buy}, hold ${a.hold}, sell ${a.sell}, strong sell ${a.strongSell}`);
  if (r.nextEarnings) lines.push(`Next earnings: ${r.nextEarnings.date}${r.nextEarnings.epsEstimate != null ? `, EPS estimate ${r.nextEarnings.epsEstimate.toFixed(2)}` : ""}`);
  for (const e of r.lastEarnings.slice(0, 2))
    lines.push(`Earnings ${e.period}: EPS ${e.actual ?? "n/a"} vs estimate ${e.estimate ?? "n/a"}${e.surprisePercent != null ? ` (surprise ${e.surprisePercent.toFixed(1)}%)` : ""}`);
  if (r.metrics) {
    const m = r.metrics;
    lines.push(
      `Key numbers: 52-week range ${m.low52w ?? "n/a"} to ${m.high52w ?? "n/a"}; P/E ${m.peTTM?.toFixed(1) ?? "n/a"}; beta ${m.beta?.toFixed(2) ?? "n/a"}; revenue growth YoY ${m.revenueGrowthYoY?.toFixed(1) ?? "n/a"}%; EPS growth YoY ${m.epsGrowthYoY?.toFixed(1) ?? "n/a"}%`
    );
  }
  if (r.insiderMspr3m != null) lines.push(`Insider share purchase ratio, last 3 months summed (negative = net selling): ${r.insiderMspr3m.toFixed(1)}`);
  return lines.join("\n");
}

/** `newsHint`: the news signal from the morning dip list, so the list and this check agree. */
async function buildRead(display: string, av: string, raw: string, newsHint: { signal: Signal; reason: string } | null): Promise<TickerRead | null> {
  const london = exchangeFor(raw)?.id === "LSE";
  const [candleResult, research] = await Promise.all([getCandles(av), london ? Promise.resolve(null) : getCompanyResearch(display)]);
  const c: Candle[] | null = candleResult.candles && candleResult.candles.length >= 40 ? candleResult.candles : null;
  const a = c ? analyze(c) : null;
  const m = research?.metrics;
  const price = research?.quote?.price ?? c?.[c.length - 1].close;
  if (price == null) return null; // no price from either source

  // Dip inputs: Finnhub's 52-week figures for US stocks; the available daily history for funds.
  const useCandles = !m?.high52w || !m?.low52w;
  if (useCandles && !c) return null;
  const last = c?.length ? c.length - 1 : 0;
  const recs = research?.analysts[0];
  const flags = chartFlags(a);
  const dipInputs = {
    price,
    dayChangePct: research?.quote?.dayChangePct ?? (c && last > 0 ? ((c[last].close - c[last - 1].close) / c[last - 1].close) * 100 : null),
    high: useCandles ? Math.max(...c!.map((x) => x.high)) : m!.high52w!,
    highLabel: useCandles ? `highest price in the last ${c!.length} trading days` : "highest price in the past year",
    low: useCandles ? Math.min(...c!.map((x) => x.low)) : m!.low52w!,
    return5d: m?.return5d ?? (c && last >= 5 ? ((c[last].close - c[last - 5].close) / c[last - 5].close) * 100 : null),
    revenueGrowthYoY: m?.revenueGrowthYoY ?? null,
    analysts: recs ? { buy: recs.strongBuy + recs.buy, hold: recs.hold, sell: recs.sell + recs.strongSell } : null,
    insiderMspr3m: research?.insiderMspr3m ?? null,
    earningsInDays: research?.nextEarnings
      ? Math.round((new Date(research.nextEarnings.date).getTime() - new Date(new Date().toISOString().slice(0, 10)).getTime()) / 864e5)
      : null,
    chartTurnedUp: flags.up,
    chartBrokeDown: flags.down,
    isFund: london || !research?.profile,
  };
  const pre = dipCheck({ ...dipInputs, newsTone: null }); // everything except the news, for the prompt

  const news = await newsFor(display, raw, research?.profile?.name ?? null);
  const newsBlock = news.length
    ? news
        .map(
          (n, i) =>
            `[${i + 1}] ${n.publishedAt.slice(0, 10)} ${n.source}: "${n.headline}"${n.about ? ` [${n.about}]` : ""}${n.summary ? ` — ${n.summary.slice(0, 260)}` : ""}`
        )
        .join("\n")
    : "No news found in the last 7 days.";
  const prompt = `You help a beginner investor decide whether a price drop in ${display} is worth buying. Their approach: buy when a price has dropped, but only with confirmation (good news, a growing business) that it's likely to recover. Write for someone who doesn't read charts: plain English, no jargon.

WHERE THE PRICE IS: ${pre.checks.map((x) => `${x.question} ${x.answer}`).join(" ")}
${pre.redFlags.length ? `Red flags: ${pre.redFlags.join(" ")}` : ""}
${newsHint ? `\nThis morning's quick read of the headlines rated the news "${newsHint.signal}" for the share price (${newsHint.reason}). Use newsTone "${toNewsTone(newsHint.signal)}" and write consistently with it, unless the news below clearly says otherwise.\n` : ""}
COMPANY DATA:
${researchBlock(research)}

NEWS (numbered; newest first):
${newsBlock}

Fill in:
- "newsTone": the overall tone of the recent news for this company's share price: "positive", "negative", "mixed", or "none" if there's no relevant news.
- "summary": 2 short sentences: what's been happening with this company and why the price is where it is, naming the key news.
- "drivers": the 3-5 news items above that matter most for the share price, by their number in "newsId", each with "impact" and "why" (1 sentence: what it means for the business, e.g. sales, profits, demand, competition, regulation).
- "upside": 1-2 sentences: what could make the price rise from here.
- "risks": 1-2 sentences: what could make it keep falling.
- "watch": 1-2 sentences: what to watch for that would confirm or cancel a recovery (upcoming events in the data, such as earnings, and the news to look out for).

Rules: use only the data above; never invent news, events or numbers, and use no figures that aren't in the data. Never forecast a price or a percentage gain, and never promise a recovery. Prefer recent, company-specific news over general market commentary. Educational, not personal advice.`;

  const { value, unsourced } = await askChecked(ReadSchema, prompt, 16000, `Read ${display}`, (v) => [
    v.summary, v.upside, v.risks, v.watch, ...v.drivers.map((d) => d.why),
  ]);
  const clean = (t: string) => dropSentencesWith(t, unsourced);
  const trend = trendSignal(dipInputs);
  return {
    dip: dipCheck({ ...dipInputs, newsTone: value.newsTone }),
    newsTone: value.newsTone,
    signals: { news: fromNewsTone(value.newsTone) ?? "neutral", trend: trend.signal, trendReason: trend.reason },
    summary: clean(value.summary),
    drivers: value.drivers
      .filter((d) => d.newsId >= 1 && d.newsId <= news.length) // only real items from the list
      .map((d) => {
        const n = news[d.newsId - 1];
        return { headline: n.headline, url: n.url, source: n.about ? `${n.about} · ${n.source}` : n.source, publishedAt: n.publishedAt, impact: d.impact, why: clean(d.why) };
      }),
    upside: clean(value.upside),
    risks: clean(value.risks),
    watch: clean(value.watch),
    research,
    newsCount: news.length,
    generatedAt: new Date().toISOString(),
  };
}

const NO_PRICE = "no price data";

/** Cached per ticker per day (the date is part of the key), so each read costs one AI call a day. */
export async function getTickerRead(
  display: string,
  av: string,
  raw: string,
  newsHint: { signal: Signal; reason: string } | null = null
): Promise<TickerRead | { error: string } | null> {
  const day = new Date().toISOString().slice(0, 10);
  const cached = unstable_cache(
    async () => {
      const read = await buildRead(display, av, raw, newsHint);
      if (!read) throw new Error(NO_PRICE); // thrown, so a missing price isn't cached all day
      return read;
    },
    ["ticker-read-v3", display, day, newsHint?.signal ?? "-"], {
    revalidate: 86400,
  });
  try {
    return await cached();
  } catch (err) {
    if (err instanceof Error && err.message === NO_PRICE) return null;
    return { error: err instanceof Error ? err.message : String(err) };
  }
}
