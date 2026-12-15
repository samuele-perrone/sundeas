import * as finnhub from "./finnhub";
import * as alphavantage from "./alphavantage";

export interface NewsArticle {
  headline: string;
  summary: string;
  url: string;
  source: string;
  sentimentScore: number | null;
  publishedAt: string; // ISO
}

export interface PriceTrend {
  changePct7d: number | null;
  changePct30d: number | null;
}

export interface TickerMarketData {
  symbolUsed: string | null;
  news: NewsArticle[];
  trend: PriceTrend | null;
}

/**
 * Work out where a ticker is listed from the forms it can arrive in:
 *   "VWRPl"  — T212 London instrument ("VWRPl_EQ") after tickerDisplay()
 *   "VWRP.L" / "VWRP.LON" — manually entered London ticker
 *   "ANT"    — T212 US instrument ("ANT_US_EQ") or a bare manual ticker (exchange unknown)
 */
function resolveListing(ticker: string): { base: string; london: boolean | null } {
  const suffixed = ticker.match(/^(.+?)\.L(ON)?$/i);
  if (suffixed) return { base: suffixed[1].toUpperCase(), london: true };
  const t212London = ticker.match(/^([A-Z0-9]+)l$/);
  if (t212London) return { base: t212London[1], london: true };
  return { base: ticker.toUpperCase(), london: null };
}

/**
 * Free-tier reality (spike-tested 2026-12-15):
 *   - Finnhub company-news: US tickers only (any ".L" symbol → 403). /stock/candle is premium → 403 always.
 *   - Alpha Vantage TIME_SERIES_DAILY: works for US ("ANT") and London ("VWRP.LON"); 1 req/s, 25/day.
 *   - Alpha Vantage NEWS_SENTIMENT: premium.
 * So: news from Finnhub (non-London listings only), price trend from Alpha Vantage.
 */
export async function getMarketData(ticker: string): Promise<TickerMarketData> {
  const { base, london } = resolveListing(ticker);
  const to = new Date();
  const from = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  let symbolUsed: string | null = null;

  const news: NewsArticle[] =
    london === true ? [] : await finnhub.fetchCompanyNews(base, fmt(from), fmt(to));
  if (news.length > 0) symbolUsed = base;

  // Unknown exchange: if Finnhub found US company news, it's a US listing; otherwise try US then London.
  const trendCandidates =
    london === true ? [`${base}.LON`] : news.length > 0 ? [base] : [base, `${base}.LON`];

  let trend: PriceTrend | null = null;
  for (const symbol of trendCandidates) {
    trend = await alphavantage.fetchPriceTrend(symbol);
    if (trend) {
      symbolUsed = symbolUsed ?? symbol;
      break;
    }
  }

  return { symbolUsed, news: news.slice(0, 5), trend };
}
