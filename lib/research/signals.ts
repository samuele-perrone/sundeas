/**
 * The news signal: what a company's latest headlines mean for its share price (an AI read of real headlines).
 * Information only: labels come from the tested rule in buy-rule.ts, never from this.
 */
export type Signal = "buy" | "sell" | "neutral";

export const fromNewsTone = (tone: "positive" | "negative" | "mixed" | "none" | null | undefined): Signal | null =>
  tone == null ? null : tone === "positive" ? "buy" : tone === "negative" ? "sell" : "neutral";

export const toNewsTone = (s: Signal): "positive" | "negative" | "mixed" =>
  s === "buy" ? "positive" : s === "sell" ? "negative" : "mixed";
