/**
 * The Dip finder's two simple signals per company, shown side by side:
 *   1. News: what the latest headlines mean for the share price (an AI read of real headlines).
 *   2. Price trend: what the price itself has been doing lately (rules, no AI).
 * Each is Buy / Sell / Neutral. Together: both Buy = worth a closer look, mixed = wait, both Sell = avoid.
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
  if (news === "buy" && trend === "buy") return { overall: "both-buy", label: "Both say buy: worth a closer look" };
  if (news === "sell" && trend === "sell") return { overall: "both-sell", label: "Both say sell: avoid for now" };
  if (news === "neutral" && trend === "neutral") return { overall: "mixed", label: "No clear signal: wait" };
  return { overall: "mixed", label: "Mixed signals: wait" };
}

export const SIGNAL_LABEL: Record<Signal, string> = { buy: "Buy", sell: "Sell", neutral: "Neutral" };
