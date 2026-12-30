import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchDipBasics } from "@/lib/finnhub";
import { dipCheck, DIP_THRESHOLD, type DipVerdict } from "@/lib/research/dip";
import { trendSignal, type Signal } from "@/lib/research/signals";
import { addLongTerm, logBuys, type LongTerm } from "./telegram-verdict";

/**
 * Daily dip finder: checks a list of well-known US stocks for big drops, using Finnhub only
 * (quote + 52-week figures + growth + analysts), and stores today's results. The news check
 * happens later, when you open a ticker on the Charts page.
 */

export const UNIVERSE: Record<string, string> = {
  AAPL: "Apple", MSFT: "Microsoft", NVDA: "Nvidia", AMZN: "Amazon", GOOGL: "Alphabet", META: "Meta",
  TSLA: "Tesla", AVGO: "Broadcom", AMD: "AMD", MU: "Micron", INTC: "Intel", QCOM: "Qualcomm",
  ORCL: "Oracle", CRM: "Salesforce", ADBE: "Adobe", NFLX: "Netflix", PLTR: "Palantir", CRWV: "CoreWeave",
  SNOW: "Snowflake", SHOP: "Shopify", UBER: "Uber", COIN: "Coinbase", MSTR: "Strategy", PYPL: "PayPal",
  JPM: "JPMorgan", GS: "Goldman Sachs", BAC: "Bank of America", V: "Visa", MA: "Mastercard",
  LLY: "Eli Lilly", UNH: "UnitedHealth", PFE: "Pfizer", JNJ: "Johnson & Johnson",
  XOM: "Exxon Mobil", CVX: "Chevron", BA: "Boeing", CAT: "Caterpillar", DIS: "Disney", NKE: "Nike",
  SBUX: "Starbucks", WMT: "Walmart", COST: "Costco", KO: "Coca-Cola", MCD: "McDonald's", HD: "Home Depot",
  ANT: "Anthropic",
};

export interface DipScanRow {
  ticker: string;
  name: string;
  price: number;
  dayChangePct: number | null;
  return5d: number | null;
  drawdownPct: number;
  high52w: number;
  low52w?: number;
  revenueGrowthYoY: number | null;
  analystBuyShare: number | null;
  earningsDate: string | null;
  preVerdict: DipVerdict; // before the news check
  stillFalling: boolean;
  trend?: Signal; // price-trend signal (rules)
  trendReason?: string;
  newsSignal?: Signal; // news signal, added by /api/dip-signals at 06:30
  newsReason?: string;
  newsKey?: string; // newest headline when the news was read, so unchanged news isn't read again
  longTerm?: LongTerm; // yearly high and 200-day average, for the Telegram BUY rule (dips only)
  checkedAt?: string; // last 4-hourly price refresh (/api/dip-watch)
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runDipScan(admin: SupabaseClient): Promise<{ scanned: number; dips: number; failed: string[] }> {
  const today = new Date().toISOString().slice(0, 10);
  const rows: DipScanRow[] = [];
  const failed: string[] = [];

  for (const [ticker, name] of Object.entries(UNIVERSE)) {
    const started = Date.now();
    // 3 Finnhub calls in parallel; one ticker failing mustn't stop the scan.
    const r = await fetchDipBasics(ticker).catch((err) => {
      console.error(`Dip scan: ${ticker} failed:`, err);
      return { quote: null, metrics: null, analysts: [] };
    });
    const m = r.metrics;
    const price = r.quote?.price;
    if (!price || !m?.high52w || !m?.low52w) {
      failed.push(ticker);
    } else {
      const recs = r.analysts[0];
      const total = recs ? recs.strongBuy + recs.buy + recs.hold + recs.sell + recs.strongSell : 0;
      const pre = dipCheck({
        price,
        dayChangePct: r.quote?.dayChangePct ?? null,
        high: m.high52w,
        highLabel: "highest price in the past year",
        low: m.low52w,
        return5d: m.return5d,
        revenueGrowthYoY: m.revenueGrowthYoY,
        analysts: recs ? { buy: recs.strongBuy + recs.buy, hold: recs.hold, sell: recs.sell + recs.strongSell } : null,
        insiderMspr3m: null,
        newsTone: null,
        earningsInDays: null,
        chartTurnedUp: false,
        chartBrokeDown: false,
        isFund: false,
      });
      rows.push({
        ticker,
        name,
        price,
        dayChangePct: r.quote?.dayChangePct ?? null,
        return5d: m.return5d,
        drawdownPct: pre.drawdownPct,
        high52w: m.high52w,
        low52w: m.low52w,
        revenueGrowthYoY: m.revenueGrowthYoY,
        analystBuyShare: total ? (recs!.strongBuy + recs!.buy) / total : null,
        earningsDate: null, // looked up in the full check on the Charts page
        preVerdict: pre.verdict,
        stillFalling: pre.checks.find((c) => c.id === "stopped")?.status !== "pass",
        ...(() => {
          const t = trendSignal({ price, low: m.low52w!, dayChangePct: r.quote?.dayChangePct ?? null, return5d: m.return5d });
          return { trend: t.signal, trendReason: t.reason };
        })(),
      });
    }
    // Finnhub free tier: 60 calls/minute; each ticker uses 3, so pace at ~19 tickers a minute (~2.5 min total).
    await sleep(Math.max(0, 3200 - (Date.now() - started)));
  }

  if (rows.length) {
    const complete = await addLongTerm(rows, DIP_THRESHOLD);
    const { error } = await admin
      .from("dip_scans")
      .upsert(complete.map((row) => ({ scanned_on: today, ticker: row.ticker, name: row.name, data: row })), { onConflict: "scanned_on,ticker" });
    if (error) throw new Error(`dip_scans upsert: ${error.message}`);
    await logBuys(admin, complete).catch((err) => console.error("Scorecard: BUYs not recorded:", err));
  }
  return { scanned: rows.length, dips: rows.filter((r) => r.drawdownPct >= DIP_THRESHOLD).length, failed };
}
