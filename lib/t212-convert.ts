import type { T212Position } from "./t212";

/** GBP per 1 unit of each currency, e.g. { GBP: 1, GBX: 0.01, USD: 0.75 }. */
export type Rates = Record<string, number>;

/**
 * Currency a position is priced in. Trading 212 reports prices in the instrument's own currency,
 * and many London shares are quoted in pence ("GBX"), so its instrument list is the real answer.
 * Without it, only US listings are certain; anything else returns null (unknown).
 */
export function positionCurrency(ticker: string, fromMetadata: Record<string, string>): string | null {
  return fromMetadata[ticker] ?? (/_US_/.test(ticker) ? "USD" : null);
}

/** Price and average cost in GBP at today's rate, so totals never add dollars to pounds. */
export function toGbp(pos: Pick<T212Position, "averagePrice" | "currentPrice">, currency: string, rates: Rates) {
  const rate = rates[currency];
  if (!rate) return null;
  return { avg: pos.averagePrice * rate, current: pos.currentPrice * rate };
}
