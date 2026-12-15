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
 * T212 tickers are bare (e.g. "VWRP" after stripping "_EQ" via tickerDisplay()),
 * but Finnhub/Alpha Vantage expect exchange-suffixed symbols for non-US names.
 * Try the bare ticker first, then the LSE suffix — good enough for a 2-holding MVP,
 * not a general ISIN-based lookup.
 */
function symbolCandidates(ticker: string): string[] {
  return [ticker, `${ticker}.L`];
}

/**
 * Finnhub first (better LSE coverage, usable on a live site's free tier),
 * Alpha Vantage as fallback when Finnhub comes back empty for a given symbol.
 */
export async function getMarketData(ticker: string): Promise<TickerMarketData> {
  const candidates = symbolCandidates(ticker);
  const to = new Date();
  const from = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  let news: NewsArticle[] = [];
  let symbolUsed: string | null = null;

  for (const symbol of candidates) {
    news = await finnhub.fetchCompanyNews(symbol, fmt(from), fmt(to));
    if (news.length > 0) {
      symbolUsed = symbol;
      break;
    }
  }
  if (news.length === 0) {
    for (const symbol of candidates) {
      news = await alphavantage.fetchCompanyNews(symbol);
      if (news.length > 0) {
        symbolUsed = symbol;
        break;
      }
    }
  }

  let trend: PriceTrend | null = null;
  for (const symbol of candidates) {
    trend = await finnhub.fetchPriceTrend(symbol);
    if (trend) {
      symbolUsed = symbolUsed ?? symbol;
      break;
    }
  }
  if (!trend) {
    for (const symbol of candidates) {
      trend = await alphavantage.fetchPriceTrend(symbol);
      if (trend) {
        symbolUsed = symbolUsed ?? symbol;
        break;
      }
    }
  }

  return { symbolUsed, news: news.slice(0, 5), trend };
}
