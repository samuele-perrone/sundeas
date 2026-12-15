import { fetchPriceTrend } from "./alphavantage";
import { getConstituentNews } from "./etf-constituents";
import { ETF_CATALOG } from "./etf-catalog";
import { fetchMarketNews } from "./finnhub";
import type { NewsArticle, PriceTrend } from "./market-data";

export interface IdeaContext {
  trend: PriceTrend | null;
  news: NewsArticle[];
}

/**
 * Real data behind an "idea to research": its price trend and recent news.
 * One loader per sync run, so market news is fetched once and each ETF at most once
 * however many portfolios suggest it (Alpha Vantage free tier: 25 calls/day).
 */
export function createIdeaContextLoader() {
  let marketNews: Promise<NewsArticle[]> | null = null;
  const cache = new Map<string, Promise<IdeaContext>>();

  async function load(ticker: string): Promise<IdeaContext> {
    const entry = ETF_CATALOG[ticker];
    if (!entry) return { trend: null, news: [] };

    marketNews ??= fetchMarketNews();
    const pattern = new RegExp(`\\b(?:${entry.news})\\b`, "i");
    let news = (await marketNews).filter((n) => pattern.test(n.headline)).slice(0, 3);

    // No general headlines for this asset class? Fall back to news on the fund's largest companies.
    if (news.length === 0) {
      const to = new Date();
      const from = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
      const fmt = (d: Date) => d.toISOString().slice(0, 10);
      news = ((await getConstituentNews(ticker, fmt(from), fmt(to))) ?? []).slice(0, 3);
    }

    const trend = await fetchPriceTrend(`${ticker}.LON`);
    return { trend, news };
  }

  return (ticker: string) => {
    if (!cache.has(ticker)) cache.set(ticker, load(ticker));
    return cache.get(ticker)!;
  };
}
