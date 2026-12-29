/**
 * The Dip finder's two simple signals per company, shown side by side:
 *   1. News: what the latest headlines mean for the share price (an AI read of real headlines).
 *   2. Price trend: what the price itself has been doing lately (rules, no AI).
 * Stored as buy / sell / neutral, but shown as "Looking better" / "Looking worse" / "Neutral": they
 * describe the recent past, they aren't instructions. Both better = worth a closer look, mixed = wait,
 * both worse = be careful.
 */

export type Signal = "buy" | "sell" | "neutral";

export interface TrendInputs {
  price: number;
  low: number; // lowest price of the past year (or of the available history)
  dayChangePct: number | null;
  return5d: number | null;
}

const p = (n: number) => `${Math.abs(n).toFixed(1)}%`;

/** Plain-English price-trend signal from this week's move and how close it is to its low. */
export function trendSignal(i: TrendInputs): { signal: Signal; reason: string } {
  const r5 = i.return5d;
  const day = i.dayChangePct;
  const nearLow = i.price <= i.low * 1.03;

  if (nearLow && (r5 == null || r5 <= 0)) {
    return { signal: "sell", reason: "Still sliding, close to its lowest price of the year" };
  }
  if (r5 != null && r5 <= -5) {
    return { signal: "sell", reason: `Falling: down ${p(r5)} this week` };
  }
  // Never call it a recovery on a day the price is falling.
  if (r5 != null && r5 >= 2 && day != null && day < 0) {
    return { signal: "neutral", reason: `Up ${p(r5)} this week, but down ${p(day)} in the latest session` };
  }
  if (r5 != null && r5 >= 2) {
    return { signal: "buy", reason: `Bouncing back: up ${p(r5)} this week` };
  }
  if (day != null && day >= 3 && (r5 == null || r5 > -3)) {
    return { signal: "buy", reason: `Jumped ${p(day)} today after a flat week` };
  }
  return {
    signal: "neutral",
    reason: r5 == null ? "No clear direction yet" : `Going sideways: ${r5 >= 0 ? "up" : "down"} ${p(r5)} this week`,
  };
}

export const fromNewsTone = (tone: "positive" | "negative" | "mixed" | "none" | null | undefined): Signal | null =>
  tone == null ? null : tone === "positive" ? "buy" : tone === "negative" ? "sell" : "neutral";

export const toNewsTone = (s: Signal): "positive" | "negative" | "mixed" =>
  s === "buy" ? "positive" : s === "sell" ? "negative" : "mixed";

export type Overall = "both-buy" | "both-sell" | "mixed" | "pending";

/** The one-line answer from the two signals. `news` null = not read yet. */
export function combine(news: Signal | null, trend: Signal): { overall: Overall; label: string } {
  if (news == null) return { overall: "pending", label: "News not checked yet" };
  if (news === "buy" && trend === "buy") return { overall: "both-buy", label: "Both looking better: worth a closer look" };
  if (news === "sell" && trend === "sell") return { overall: "both-sell", label: "Both looking worse: be careful" };
  if (news === "neutral" && trend === "neutral") return { overall: "mixed", label: "No clear signal: wait" };
  return { overall: "mixed", label: "Mixed signals: wait" };
}

export const SIGNAL_LABEL: Record<Signal, string> = { buy: "Looking better", sell: "Looking worse", neutral: "Neutral" };

/**
 * Tested 29 Dec 2026 on ~5 years of daily prices for 45 of the companies we follow (24,183 days when one was
 * 15%+ below its yearly high): 20 trading days after a "looking better" price trend the price was higher
 * 50.2% of the time, vs 51.7% for any dip day and 54.9% after "looking worse". No predictive value.
 */
export const TREND_TEST_NOTE =
  "These describe recent news and prices; they don't predict what happens next. When we tested the price trend on 5 years of past prices, \"looking better\" was followed by a higher price a month later only about half the time.";

/** How the daily briefing's per-holding signal is shown: a description, not an instruction. */
export const VERDICT_LABEL: Record<"BUY" | "SELL" | "HOLD", string> = { BUY: "Looking better", SELL: "Looking worse", HOLD: "Steady" };
