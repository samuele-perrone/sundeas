import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { ETF_CATALOG, baseTicker, catalogForPrompt } from "@/lib/etf-catalog";
import { dropSentencesWith, unsourcedIn } from "@/lib/figure-check";
import { createAdminClient } from "@/lib/supabase/admin";
import type { NewsArticle, PriceTrend } from "@/lib/market-data";
import type { IdeaContext } from "@/lib/idea-context";

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Claude Opus 5.5: thinking is always on (adaptive); effort controls depth, latency and cost.
// Its default effort is "medium" — set explicitly so a default change can't shift behaviour.
const MODEL = "claude-opus-5-5";
const EFFORT = "medium" as const;

// Structured outputs: the API guarantees replies match these shapes (no regex-scraping JSON).
const InsightSchema = z.object({
  marketContext: z.string(),
  assessment: z.string(),
  recommendation: z.string(),
  riskNote: z.string(),
  suggestions: z.array(z.object({ title: z.string(), reason: z.string(), exampleTicker: z.string().nullable() })),
});
const SignalsSchema = z.object({
  signals: z.array(
    z.object({
      ticker: z.string(),
      verdict: z.enum(["BUY", "SELL", "HOLD"]),
      rationale: z.string(),
      tone: z.enum(["positive", "mixed", "negative"]),
      upside: z.string(),
      risks: z.string(),
    })
  ),
});
const OutlooksSchema = z.object({
  outlooks: z.array(
    z.object({ ticker: z.string(), tone: z.enum(["positive", "mixed", "negative"]), upside: z.string(), risks: z.string() })
  ),
});

/** One structured request. Throws on a refusal, a cut-off reply or an unparsable one. */
async function ask<S extends z.ZodType>(schema: S, prompt: string, maxTokens: number, label: string): Promise<z.infer<S>> {
  const res = await anthropic.messages.parse({
    model: MODEL,
    max_tokens: maxTokens, // covers thinking + reply
    output_config: { effort: EFFORT, format: zodOutputFormat(schema) },
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason === "refusal") {
    throw new Error(`${label}: Claude declined (${res.stop_details?.category ?? "no category"})`);
  }
  if (res.stop_reason === "max_tokens") throw new Error(`${label}: reply cut off at max_tokens=${maxTokens}`);
  if (!res.parsed_output) throw new Error(`${label}: no parsable output`);
  return res.parsed_output as z.infer<S>;
}

/**
 * ask() plus the figure check: any percentage/amount/decimal in the reply must appear in the
 * prompt's data. One retry naming the offenders; whatever is still unsourced is returned so the
 * caller can drop those sentences.
 */
async function askChecked<S extends z.ZodType>(
  schema: S,
  prompt: string,
  maxTokens: number,
  label: string,
  texts: (v: z.infer<S>) => string[]
): Promise<{ value: z.infer<S>; unsourced: string[] }> {
  let value = await ask(schema, prompt, maxTokens, label);
  let unsourced = unsourcedIn(texts(value), prompt);
  if (unsourced.length > 0) {
    console.warn(`${label}: figures not in the data (${unsourced.join(", ")}); retrying once`);
    value = await ask(
      schema,
      `${prompt}\n\nA previous draft used these figures, which are NOT in the data above: ${unsourced.join(", ")}. Write it again without them; describe direction or size in words instead.`,
      maxTokens,
      label
    );
    unsourced = unsourcedIn(texts(value), prompt);
    if (unsourced.length > 0) console.warn(`${label}: still unsourced after retry (${unsourced.join(", ")}); dropping those sentences`);
  }
  return { value, unsourced };
}

export interface HoldingSummary {
  ticker: string;
  name: string;
  // Undefined/null for a watch-only holding — tracked for news/signal, not balance.
  quantity?: number | null;
  avgBuyPrice?: number | null;
  currentPrice?: number | null;
  value?: number;
  allocationPct?: number;
  pnlPct?: number;
  targetWeight?: number | null;
  marketHours?: string | null; // "London Stock Exchange · Open now · closes 16:30" at send time (emails)
}

export interface HoldingSignal {
  ticker: string;
  verdict: 'BUY' | 'SELL' | 'HOLD';
  rationale: string; // one short phrase, max 10 words
  // Same "why it could rise / what could hold it back" view the potential buys get.
  // Optional: briefings saved before 2026-12-15 21:30 don't have them.
  tone?: "positive" | "mixed" | "negative";
  upside?: string;
  risks?: string;
  trend7d?: number | null;
  trend30d?: number | null;
}

/** Balanced, data-grounded view on an idea's example ETF. Not a forecast. */
export interface IdeaOutlook {
  tone: "positive" | "mixed" | "negative"; // tone of the recent news, not a price prediction
  upside: string;                          // why it could rise
  risks: string;                           // what could hold it back
  trend7d: number | null;
  trend30d: number | null;
  news: { headline: string; url: string; source: string; publishedAt: string }[];
}

export interface PortfolioInsight {
  marketContext: string;   // what's happening in markets relevant to holdings
  assessment: string;      // hold vs rebalance — plain English
  recommendation: string;  // single clear action or non-action
  riskNote: string;        // one sentence on concentration / risk
  suggestions: {           // ideas to research — gaps in the portfolio, each with an example ETF
    title: string;
    reason: string;
    exampleTicker?: string | null; // validated against lib/etf-catalog.ts; anything else is dropped
    exampleName?: string;
    outlook?: IdeaOutlook;          // added by addIdeaOutlooks() from real news + price data
  }[];
  holdingSignals: HoldingSignal[]; // per-holding educational signal
}

const DAILY_FOCUS: Record<number, { label: string; instruction: string }> = {
  0: {
    label: "Long-term perspective",
    instruction: `Zoom out to the long term. For marketContext, explain in general terms how the asset classes in this portfolio have tended to behave over long periods (without quoting figures), and how today's news fits that picture. For assessment, reflect on how this portfolio is positioned for a 10–20 year horizon. For recommendation, give one thought on how a long-term investor in this position might think about their next move. For suggestions, focus on assets that have historically complemented this type of portfolio over long periods.`,
  },
  1: {
    label: "Week ahead",
    instruction: `Focus on what's happening in markets this week. For marketContext, identify any notable economic data releases, central bank decisions, or earnings reports this week that are relevant to the sectors or asset classes in this portfolio. For assessment, explain how these events might affect the holdings. For recommendation, give one piece of educational context about how investors typically position around these kinds of events. For suggestions, focus on defensive or counter-cyclical assets relevant to the upcoming week.`,
  },
  2: {
    label: "Holding deep-dive",
    instruction: `Pick the largest holding and explain it in depth. For marketContext, describe what this fund holds (from its description), which companies in today's news dominate it, and how its price has moved over the last 7 and 30 days. For assessment, explain what this one holding's dominance means for the portfolio's overall exposure — sectors, geographies, currencies. For recommendation, give one educational thought on concentration in a single fund. For suggestions, focus on what this holding lacks (e.g. missing sectors, geographies, or bond exposure).`,
  },
  3: {
    label: "Risk & concentration",
    instruction: `Focus entirely on risk. For marketContext, explain the main macro risks currently facing the sectors and geographies in this portfolio. For assessment, analyse concentration risk: how correlated are the holdings, what happens if UK equities drop 30%, and are there hidden overlaps between funds. For recommendation, give one educational thought on how investors historically manage concentration risk. For suggestions, focus on uncorrelated assets or strategies that have historically provided ballast in equity downturns.`,
  },
  4: {
    label: "Diversification gaps",
    instruction: `Focus on what's missing. For marketContext, briefly note how global equity markets (US, emerging markets, Asia) have performed relative to UK equities recently. For assessment, explain which asset classes, geographies, or sectors are entirely absent from this portfolio and what exposure that means the investor lacks. For recommendation, give one educational thought on why geographic diversification has historically mattered. For suggestions, be specific about the exact gaps (e.g. US equities, bonds, commodities, small-cap) and why each one is educationally worth understanding.`,
  },
  5: {
    label: "Weekly wrap",
    instruction: `Wrap up the week. For marketContext, summarise what happened in markets this week that is relevant to these holdings — any notable moves in UK equities, interest rate news, or sector rotation. For assessment, reflect on how the portfolio would have fared this week and why. For recommendation, give one educational thought about what to watch going into the weekend or next week. For suggestions, focus on any opportunities or risks that the week's events have highlighted for this type of portfolio.`,
  },
  6: {
    label: "Investing concepts",
    instruction: `Teach something useful. Pick one investing concept directly relevant to this portfolio — e.g. pound-cost averaging, rebalancing, the equity risk premium, home bias, or sequence-of-returns risk. For marketContext, introduce the concept and why it applies here. For assessment, explain how this portfolio illustrates or is affected by this concept. For recommendation, give one educational thought on how understanding this concept might change how the investor thinks about their portfolio. For suggestions, focus on tools or approaches related to this concept (e.g. if covering home bias, suggest global diversifiers).`,
  },
};

export async function generateDailyInsight(
  holdings: HoldingSummary[],
  totalValue: number,
  currency = "GBP",
  date?: string,
  newsByTicker: Record<string, NewsArticle[]> = {},
  trendByTicker: Record<string, PriceTrend | null> = {}
): Promise<PortfolioInsight> {
  const today = date ? new Date(date) : new Date();
  const held = new Set(holdings.map((h) => baseTicker(h.ticker)));
  const dayOfWeek = today.getDay();
  const focus = DAILY_FOCUS[dayOfWeek];
  const dateStr = today.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  const holdingsList = holdings
    .map((h) => {
      const sizeLine =
        h.quantity != null && h.allocationPct != null && h.pnlPct != null
          ? `${h.allocationPct.toFixed(1)}% of portfolio, P&L ${h.pnlPct >= 0 ? "+" : ""}${h.pnlPct.toFixed(1)}%`
          : "watch-only — no position size tracked";
      // Give the model the fund's real description so it doesn't invent one (it once called VWRP "ex-UK").
      const fund = ETF_CATALOG[baseTicker(h.ticker)];
      const fundLine = fund ? ` — ${fund.name}: ${fund.covers}` : "";
      return `- ${h.name} (${h.ticker})${fundLine}: ${sizeLine}` + (h.targetWeight ? `, target ${h.targetWeight}%` : "");
    })
    .join("\n");

  const marketDataBlock = holdings
    .map((h) => {
      const trend = trendByTicker[h.ticker];
      const news = newsByTicker[h.ticker] ?? [];
      const trendLine = trend
        ? `Price trend: ${trend.changePct7d != null ? `${trend.changePct7d >= 0 ? "+" : ""}${trend.changePct7d.toFixed(1)}% over 7 days` : "n/a"}, ${trend.changePct30d != null ? `${trend.changePct30d >= 0 ? "+" : ""}${trend.changePct30d.toFixed(1)}% over 30 days` : "n/a"}.`
        : "Price trend: no data available.";
      const isEtf = news.some((n) => n.about);
      const newsLines = news.length
        ? news
            .slice(0, isEtf ? 8 : 3)
            .map((n) => `  - ${n.about ? `[${n.about}] ` : ""}"${n.headline}" (${n.source}, ${new Date(n.publishedAt).toLocaleDateString("en-GB")})`)
            .join("\n")
        : "  - No recent news found.";
      return `${h.ticker}:\n${trendLine}\n${newsLines}`;
    })
    .join("\n\n");

  const etfNewsNote = `News lines tagged [Company ≈X% of fund] belong to a fund (ETF) holding: they are about one of the fund's largest underlying companies, not about the fund itself. Weigh each story's effect on the fund in proportion to that weight — a company at ~4% of a global fund moves it only slightly, even on big news — and say so when you reference it.`;

  const insightPrompt = `You are an investment education assistant. Today is ${dateStr}.

Portfolio (total value: ${currency} ${totalValue.toLocaleString("en-GB", { minimumFractionDigits: 2 })}):
${holdingsList}

Recent news and price trend per holding (real data — use this, not general knowledge of these assets):
${marketDataBlock}

${etfNewsNote}

TODAY'S FOCUS: ${focus.label}
${focus.instruction}

Fill in these fields:
- "marketContext": 2-3 sentences — follow the focus instructions above, grounded in the real news/trend data given.
- "assessment": 2-3 sentences — follow the focus instructions above.
- "recommendation": 1-2 sentences — follow the focus instructions above.
- "riskNote": 1 sentence on the single most relevant risk given today's focus angle.
- "suggestions": an array of 2-3 ideas to research, each an object with "title" (the gap or asset class, e.g. "Global bonds"), "reason" (1-2 sentences on what it would add to THIS portfolio and the trade-off — follow the focus instructions above), and "exampleTicker" (one ticker from the list below that is a typical way to get that exposure, or null if none fits). Use only tickers from this list; never one the portfolio already holds:
${catalogForPrompt(held)}

Accuracy rules (these override the focus instructions):
- Describe a fund only with the description given above. If a holding has no description, don't state what it tracks, its fees or its history.
- Use no figures (fees, returns, yields, percentages, historical averages) except those in the data above.
- Each suggestion's "title" must describe what its exampleTicker fund actually holds (e.g. IGLT is UK government bonds, not equities).

Important: frame everything as educational information, not personal financial advice. Do not say "you should" — use "it may be worth considering", "historically", "educational context" or similar language. Be specific and concrete — avoid generic statements that would apply to any portfolio. Make the content genuinely different from a generic daily briefing.`;

  const signalsPrompt = `For each holding below, give an educational BUY/SELL/HOLD signal based on the REAL recent news and price trend data provided — not general knowledge of the asset.

Holdings:
${holdingsList}

Recent news and price trend per holding:
${marketDataBlock}

${etfNewsNote}

One entry per holding in "signals":
- "ticker" exactly as written above, and "verdict"
- "rationale": at most 8 words, referencing the specific news or trend
- "tone": the tone of this holding's recent news and trend ("positive", "mixed" or "negative"), not a prediction
- "upside": 1-2 sentences on what in this news or trend could support the price rising
- "risks": 1 sentence on what could hold it back

Rules: use no figures except those in the data above, and name the specific news you rely on. Never forecast a price, a percentage gain or a target, and never say it "will" rise; use "could", "may", "if". If a holding has no news, say so in "upside" and base it on the trend alone. Plain English, educational, never "you should".`;

  const [insightResult, signalsResult] = await Promise.all([
    askChecked(InsightSchema, insightPrompt, 16000, "Insight", (v) => [
      v.marketContext, v.assessment, v.recommendation, v.riskNote, ...v.suggestions.flatMap((x) => [x.title, x.reason]),
    ]),
    // Signals are secondary: a failure here shouldn't lose the whole briefing.
    askChecked(SignalsSchema, signalsPrompt, 10000, "Signals", (v) =>
      v.signals.flatMap((x) => [x.rationale, x.upside, x.risks])
    ).catch((err) => {
      console.error(err);
      return { value: { signals: [] as z.infer<typeof SignalsSchema>["signals"] }, unsourced: [] as string[] };
    }),
  ]);

  const { value: insight, unsourced } = insightResult;
  // The model may answer "VWRP" for the data key "VWRPl": match on the London-suffix-free form.
  const norm = (t: string) => t.split("_")[0].replace(/^([A-Z0-9.]+)l$/, "$1").toUpperCase();
  const trendFor = (t: string) => {
    const key = Object.keys(trendByTicker).find((k) => norm(k) === norm(t));
    return key ? trendByTicker[key] : null;
  };
  const clean = (t: string) => dropSentencesWith(t, unsourced);

  return {
    marketContext: clean(insight.marketContext),
    assessment: clean(insight.assessment),
    recommendation: clean(insight.recommendation),
    riskNote: clean(insight.riskNote),
    // Keep an example ticker only if it's in the catalog and not already held.
    suggestions: insight.suggestions.map((x) => {
      const t = x.exampleTicker?.toUpperCase().trim();
      const entry = t && !held.has(t) ? ETF_CATALOG[t] : undefined;
      return { title: x.title, reason: clean(x.reason), exampleTicker: entry ? t : null, exampleName: entry?.name };
    }),
    // A rationale is one short phrase, so drop a signal's rationale rather than part of it.
    holdingSignals: signalsResult.value.signals.map((x) => {
      const trend = trendFor(x.ticker);
      return {
        ...x,
        rationale: signalsResult.unsourced.some((f) => x.rationale.includes(f)) ? "" : x.rationale,
        upside: dropSentencesWith(x.upside, signalsResult.unsourced),
        risks: dropSentencesWith(x.risks, signalsResult.unsourced),
        trend7d: trend?.changePct7d ?? null,
        trend30d: trend?.changePct30d ?? null,
      };
    }),
  };
}

export async function saveInsight(portfolioId: string, insight: PortfolioInsight) {
  const admin = createAdminClient();
  await admin.from("insights").insert({
    portfolio_id: portfolioId,
    content: insight.recommendation,
    market_context: insight as unknown as Record<string, unknown>,
  });
}

/**
 * Adds an outlook to each idea that has an example ETF: its real price trend, recent news,
 * and a balanced "why it could rise / what could hold it back" written only from that data.
 */
export async function addIdeaOutlooks(
  suggestions: PortfolioInsight["suggestions"],
  getContext: (ticker: string) => Promise<IdeaContext>
): Promise<PortfolioInsight["suggestions"]> {
  const withTicker = suggestions.filter((s) => s.exampleTicker);
  if (withTicker.length === 0) return suggestions;

  const contexts = new Map<string, IdeaContext>();
  for (const s of withTicker) contexts.set(s.exampleTicker!, await getContext(s.exampleTicker!));

  const pct = (v: number | null | undefined) => (v == null ? "n/a" : `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`);
  const block = withTicker
    .map((s) => {
      const ctx = contexts.get(s.exampleTicker!)!;
      const news = ctx.news.length
        ? ctx.news
            .map((n) => `  - ${n.about ? `[${n.about}] ` : ""}"${n.headline}" (${n.source}, ${new Date(n.publishedAt).toLocaleDateString("en-GB")})${n.summary ? ` — ${n.summary.slice(0, 220)}` : ""}`)
            .join("\n")
        : "  - No recent news found.";
      return `${s.exampleTicker} — ${s.exampleName} (idea: ${s.title})\nPrice trend: ${pct(ctx.trend?.changePct7d)} over 7 days, ${pct(ctx.trend?.changePct30d)} over 30 days.\nRecent news:\n${news}`;
    })
    .join("\n\n");

  const prompt = `You are an investment education assistant. For each fund below, write a short, balanced outlook using ONLY the price trend and news given.

${block}

One entry per fund in "outlooks": "ticker" exactly as written above, "tone", "upside" (1-2 sentences: what in this news or trend could support the fund rising) and "risks" (1 sentence: what could hold it back).

Rules:
- "tone" describes the recent news and trend, not a prediction.
- Never forecast a price, a percentage gain or a target, and never say it "will" rise. Use "could", "may", "if".
- Use no figures except the price trend numbers given. Name the specific news you rely on.
- Where a news line is tagged [Company ≈X% of fund], it is about one of the fund's holdings; weigh it by that weight.
- If there is no news, say so in "upside" and base it on the trend alone.
- Plain English, educational, never "you should".`;

  let parsed: z.infer<typeof OutlooksSchema>["outlooks"] = [];
  let unsourced: string[] = [];
  try {
    const result = await askChecked(OutlooksSchema, prompt, 8000, "Idea outlooks", (v) =>
      v.outlooks.flatMap((o) => [o.upside, o.risks])
    );
    parsed = result.value.outlooks;
    unsourced = result.unsourced;
  } catch (err) {
    console.error("Idea outlooks failed:", err);
  }

  return suggestions.map((s) => {
    if (!s.exampleTicker) return s;
    const ctx = contexts.get(s.exampleTicker)!;
    const o = parsed.find((p) => p.ticker?.toUpperCase() === s.exampleTicker);
    if (!o?.upside || !o?.risks) return s;
    return {
      ...s,
      outlook: {
        tone: o.tone,
        upside: dropSentencesWith(o.upside, unsourced),
        risks: dropSentencesWith(o.risks, unsourced),
        trend7d: ctx.trend?.changePct7d ?? null,
        trend30d: ctx.trend?.changePct30d ?? null,
        news: ctx.news.slice(0, 2).map((n) => ({
          headline: n.headline,
          url: n.url,
          source: n.about ? `${n.about} · ${n.source}` : n.source,
          publishedAt: n.publishedAt,
        })),
      },
    };
  });
}
