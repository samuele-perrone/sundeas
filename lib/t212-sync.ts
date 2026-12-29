import type { SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { fetchGbpRate } from "./alphavantage";
import { getCash, getInstrumentCurrencies, getPortfolio, tickerDisplay } from "./t212";
import { positionCurrency, toGbp, type Rates } from "./t212-convert";

// One Alpha Vantage call per currency per 12h (25/day free tier). Throws on failure, so failures aren't cached.
export const gbpRate = (currency: string) => unstable_cache(() => fetchGbpRate(currency), ["gbp-rate-v1", currency], { revalidate: 43200 })();

/**
 * Pull one Trading 212 portfolio into the database: the single path used by connect, the Sync
 * button and the daily cron. Prices are stored in GBP, positions that have been closed are
 * removed, and cash_available is uninvested cash only.
 */
export async function syncT212Portfolio(
  admin: SupabaseClient,
  portfolio: { id: string; t212_api_key: string; t212_api_secret?: string | null }
): Promise<{ count: number; removed: number; cashFree: number }> {
  const secret = portfolio.t212_api_secret ?? undefined;
  const [positions, cash] = await Promise.all([getPortfolio(portfolio.t212_api_key, secret), getCash(portfolio.t212_api_key, secret)]);
  if (!Array.isArray(positions)) throw new Error("Trading 212 returned an unexpected holdings list");

  // Currency per position: cached per ticker set for a day (the instrument endpoint is heavily rate-limited).
  const tickers = positions.map((p) => p.ticker).sort();
  let currencies: Record<string, string> = {};
  if (tickers.length > 0) {
    currencies = await unstable_cache(
      () => getInstrumentCurrencies(portfolio.t212_api_key, secret, tickers),
      ["t212-currencies-v1", tickers.join(",")],
      { revalidate: 86400 }
    )().catch((err) => {
      console.error("T212 instrument list unavailable:", err);
      return {};
    });
  }
  const rates: Rates = { GBP: 1, GBX: 0.01 };
  for (const c of new Set(tickers.map((t) => positionCurrency(t, currencies)))) {
    if (c && !(c in rates)) rates[c] = await gbpRate(c);
  }

  const now = new Date().toISOString();
  const rows = positions.map((pos) => {
    const currency = positionCurrency(pos.ticker, currencies) ?? "GBP";
    const gbp = toGbp(pos, currency, rates);
    if (!gbp) throw new Error(`No exchange rate for ${currency}`);
    return {
      portfolio_id: portfolio.id,
      ticker: pos.ticker,
      name: tickerDisplay(pos.ticker),
      quantity: pos.quantity,
      avg_buy_price: gbp.avg,
      current_price: gbp.current,
      last_synced_at: now,
    };
  });

  if (rows.length > 0) {
    const { error } = await admin.from("holdings").upsert(rows, { onConflict: "portfolio_id,ticker" });
    if (error) throw new Error(`Saving holdings: ${error.message}`);
  }

  // Positions sold since the last sync: Trading 212 no longer lists them, so they must go here too.
  const { data: existing, error: readError } = await admin.from("holdings").select("id, ticker").eq("portfolio_id", portfolio.id);
  if (readError) throw new Error(`Reading holdings: ${readError.message}`);
  const open = new Set(tickers);
  const closed = (existing ?? []).filter((h) => !open.has(h.ticker)).map((h) => h.id);
  if (closed.length > 0) {
    const { error } = await admin.from("holdings").delete().in("id", closed);
    if (error) throw new Error(`Removing closed positions: ${error.message}`);
  }

  const { error: cashError } = await admin.from("portfolios").update({ cash_available: cash.free }).eq("id", portfolio.id);
  if (cashError) throw new Error(`Saving cash: ${cashError.message}`);
  return { count: rows.length, removed: closed.length, cashFree: cash.free };
}
