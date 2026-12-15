import Anthropic from "@anthropic-ai/sdk";
import { ETF_CATALOG, baseTicker, catalogForPrompt } from "@/lib/etf-catalog";
import { createAdminClient } from "@/lib/supabase/admin";
import type { NewsArticle, PriceTrend } from "@/lib/market-data";
import type { IdeaContext } from "@/lib/idea-context";

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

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

Respond with a JSON object with exactly these five fields:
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

  const signalsPrompt = `For each holding below, give a BUY/SELL/HOLD signal based on the REAL recent news and price trend data provided — not general knowledge of the asset. Reply with ONLY a valid JSON array — no other text.

Holdings:
${holdingsList}

Recent news and price trend per holding:
${marketDataBlock}

${etfNewsNote}

Each item: {"ticker":"<exact ticker>","verdict":"BUY"|"SELL"|"HOLD","rationale":"<max 8 words, no quotes, reference the news or trend>"}

Example: [{"ticker":"VWRP","verdict":"HOLD","rationale":"flat trend, no material news this week"},{"ticker":"ANT","verdict":"BUY","rationale":"up 6% on strong earnings this week"}]`;

  const [insightMsg, signalsMsg] = await Promise.all([
    anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 2000,
      messages: [{ role: "user", content: insightPrompt }],
    }),
    anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1800,
      messages: [{ role: "user", content: signalsPrompt }],
    }),
  ]);

  const insightText = insightMsg.content[0].type === "text" ? insightMsg.content[0].text : "";
  const signalsText = signalsMsg.content[0].type === "text" ? signalsMsg.content[0].text : "";

  const jsonMatch = insightText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("Claude did not return valid JSON for insight");

  const parsed = JSON.parse(jsonMatch[0]) as PortfolioInsight;

  // Keep an example ticker only if it's in the catalog and not already held.
  parsed.suggestions = (parsed.suggestions ?? []).map((s) => {
    const t = s.exampleTicker?.toUpperCase().trim();
    const entry = t && !held.has(t) ? ETF_CATALOG[t] : undefined;
    return { ...s, exampleTicker: entry ? t : null, exampleName: entry?.name };
  });

  try {
    const arrMatch = signalsText.match(/\[[\s\S]*\]/);
    parsed.holdingSignals = arrMatch ? JSON.parse(arrMatch[0]) : [];
  } catch {
    parsed.holdingSignals = [];
  }

  return parsed;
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

  const prompt = `You are an investment education assistant. For each fund below, write a short, balanced outlook using ONLY the price trend and news given. Reply with ONLY a valid JSON array, no other text.

${block}

Each item: {"ticker":"<exact ticker>","tone":"positive"|"mixed"|"negative","upside":"<1-2 sentences: what in this news or trend could support the fund rising>","risks":"<1 sentence: what could hold it back>"}

Rules:
- "tone" describes the recent news and trend, not a prediction.
- Never forecast a price, a percentage gain or a target, and never say it "will" rise. Use "could", "may", "if".
- Use no figures except the price trend numbers given. Name the specific news you rely on.
- Where a news line is tagged [Company ≈X% of fund], it is about one of the fund's holdings; weigh it by that weight.
- If there is no news, say so in "upside" and base it on the trend alone.
- Plain English, educational, never "you should".`;

  let parsed: { ticker: string; tone: IdeaOutlook["tone"]; upside: string; risks: string }[] = [];
  try {
    const msg = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1500,
      messages: [{ role: "user", content: prompt }],
    });
    const text = msg.content[0].type === "text" ? msg.content[0].text : "";
    const arr = text.match(/\[[\s\S]*\]/);
    parsed = arr ? JSON.parse(arr[0]) : [];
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
        tone: (["positive", "mixed", "negative"] as const).includes(o.tone) ? o.tone : "mixed",
        upside: o.upside,
        risks: o.risks,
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
