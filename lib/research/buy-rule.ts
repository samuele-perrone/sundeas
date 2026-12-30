import type { SupabaseClient } from "@supabase/supabase-js";
import { longTerm } from "@/lib/market-stats";
import type { DipScanRow } from "./dip-scan";
import type { Signal } from "./signals";

/**
 * The BUY rule used everywhere (Dip finder page, email, Telegram): a dip in a long-term uptrend, meant to be held about 3 months. The price is at
 * least 15% below its highest close of the year, but above its average of the last 200 trading days.
 *
 * Why (tested 30 Dec 2026, 10 years of daily prices, 87 of the S&P 100 as it stood around 2015, 13 rules compared):
 * 63 trading days later 58.4% of these picks had beaten the S&P 500, against 47.1% for any share, in both halves
 * of the period and after currency fees. The previous rule (dip + bouncing price trend) managed 48.5%, and shares it
 * marked SELL did no worse than the rest, so there is no SELL label. Not proven: t-statistic about 1.3, and one
 * of 13 rules can look good by luck. News isn't part of the rule because it couldn't be tested. The scorecard
 * (`scorecard.ts`) checks the rule on new data.
 */

export const HOLD_DAYS = 91; // 63 trading days
const MIN_DIP = 0.15;

export interface LongTerm { high: number; avg200: number }

export const passesRule = (price: number, t: LongTerm | null | undefined): boolean => !!t && price <= t.high * (1 - MIN_DIP) && price > t.avg200;

export const isBuy = (row: DipScanRow) => passesRule(row.price, row.longTerm);

export type DipLabel = "BUY" | "HOLD" | "WAIT";
/** HOLD for anything the user already owns: there is no tested reason to sell. */
export const dipLabel = (row: DipScanRow, owned: string[]): DipLabel => (owned.includes(row.ticker) ? "HOLD" : isBuy(row) ? "BUY" : "WAIT");

/** "17% below its high, long-term trend up" */
export const trendLine = (price: number, t: LongTerm | null | undefined) =>
  t ? `${Math.max(0, (1 - price / t.high) * 100).toFixed(0)}% below its high, long-term trend ${price > t.avg200 ? "up" : "down"}` : "Long-term trend not available right now";

const WORD: Record<Signal, string> = { buy: "positive", sell: "negative", neutral: "neutral" };
export const newsLine = (news: Signal | null | undefined, reason: string | undefined) => (news ? `News ${WORD[news]}${reason ? `: ${reason}` : ""}` : "News not checked");

export const RULE_NOTE =
  "BUY = a dip of 15% or more in a large US company still in a long-term uptrend, to hold about 3 months. HOLD = you own it. WAIT = doesn't pass. In a 10-year test 58% of these beat the S&P 500, against 47% for any share. Promising, not proven. News is for information only.";

/** Adds each dip's yearly high and 200-day average. A failed lookup keeps the previous values. */
export async function addLongTerm(rows: DipScanRow[], minDrawdownPct: number): Promise<DipScanRow[]> {
  const out: DipScanRow[] = [];
  for (let i = 0; i < rows.length; i += 8) {
    out.push(
      ...(await Promise.all(
        rows.slice(i, i + 8).map(async (row) => {
          if (row.drawdownPct < minDrawdownPct) return row;
          const t = await longTerm(row.ticker.replace(".", "-")).catch(() => null);
          return t ? { ...row, longTerm: { high: t.high, avg200: t.avg200 } } : row;
        })
      ))
    );
  }
  return out;
}

/** Records new BUYs for the scorecard: at most one per company per holding period, as in the test. */
export async function logBuys(admin: SupabaseClient, rows: DipScanRow[]): Promise<void> {
  const buys = rows.filter(isBuy);
  if (!buys.length) return;
  const since = new Date(Date.now() - HOLD_DAYS * 864e5).toISOString().slice(0, 10);
  const { data: open, error } = await admin.from("buy_signals").select("ticker").gt("signaled_on", since);
  if (error) throw new Error(`buy_signals: ${error.message}`);
  const logged = new Set((open ?? []).map((r) => r.ticker as string));
  const fresh = buys.filter((r) => !logged.has(r.ticker));
  if (!fresh.length) return;
  const today = new Date().toISOString().slice(0, 10);
  const { error: saveError } = await admin
    .from("buy_signals")
    .upsert(fresh.map((r) => ({ ticker: r.ticker, name: r.name, signaled_on: today, price: r.price })), { onConflict: "ticker,signaled_on", ignoreDuplicates: true });
  if (saveError) throw new Error(`buy_signals: ${saveError.message}`);
}
