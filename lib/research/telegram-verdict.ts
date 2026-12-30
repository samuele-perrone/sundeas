import type { Signal } from "./signals";

/**
 * The user's own rule for every Telegram message (their request, 30 Dec 2026):
 * news and chart both positive = BUY; news or chart negative = SELL; anything else = HOLD (WAIT for a share they don't own).
 */
export type Verdict = "BUY" | "SELL" | "HOLD";

export const verdict = (news: Signal | null, chart: Signal): Verdict =>
  news === "sell" || chart === "sell" ? "SELL" : news === "buy" && chart === "buy" ? "BUY" : "HOLD";

export const VERDICT_ICON: Record<Verdict, string> = { BUY: "🟢", SELL: "🔴", HOLD: "🟡" };

export const signalWord = (s: Signal | null) => (s == null ? "not checked" : { buy: "positive", sell: "negative", neutral: "neutral" }[s]);

/** "News negative: reason" on one line, "Chart neutral: reason" on the next. */
export const signalLines = (news: Signal | null, newsReason: string | undefined, chart: Signal, chartReason: string | undefined) =>
  `News ${signalWord(news)}${newsReason ? `: ${newsReason}` : ""}\nChart ${signalWord(chart)}${chartReason ? `: ${chartReason}` : ""}`;

export const RULE_NOTE =
  "BUY = news and chart both positive. SELL = either one negative. These labels follow that rule only: in a 5-year test the chart signal was right about half the time.";
