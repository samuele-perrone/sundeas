import { unstable_cache } from "next/cache";
import { fetchDailyCandles } from "../alphavantage";
import type { Candle } from "./indicators";

/**
 * Daily candles cached for 12h across requests (Next data cache). Only successful results are
 * cached: fetchDailyCandles throws on rate limits/quota, and a thrown call isn't stored.
 */
const cachedCandles = unstable_cache((avSymbol: string) => fetchDailyCandles(avSymbol), ["av-daily-candles-v1"], {
  revalidate: 43200,
});

export async function getCandles(avSymbol: string): Promise<{ candles: Candle[] } | { candles: null; error: string }> {
  try {
    return { candles: await cachedCandles(avSymbol) };
  } catch (err) {
    return { candles: null, error: err instanceof Error ? err.message : String(err) };
  }
}
