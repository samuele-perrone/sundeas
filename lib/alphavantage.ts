import type { NewsArticle, PriceTrend } from "./market-data";

const BASE = "https://www.alphavantage.co/query";

async function avFetch<T>(params: Record<string, string>): Promise<T> {
  const url = new URL(BASE);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("apikey", process.env.ALPHA_VANTAGE_API_KEY!);

  const res = await fetch(url.toString(), { next: { revalidate: 0 } });
  if (!res.ok) {
    throw new Error(`Alpha Vantage ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

interface AvFeedItem {
  title: string;
  summary: string;
  url: string;
  source: string;
  overall_sentiment_score?: string;
  time_published: string; // "20260115T093000"
}

function parseAvTimestamp(raw: string): string {
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (!m) return new Date().toISOString();
  const [, y, mo, d, h, mi, s] = m;
  return new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`).toISOString();
}

export async function fetchCompanyNews(symbol: string): Promise<NewsArticle[]> {
  try {
    const data = await avFetch<{ feed?: AvFeedItem[] }>({
      function: "NEWS_SENTIMENT",
      tickers: symbol,
    });
    return (data.feed ?? []).slice(0, 10).map((item) => ({
      headline: item.title,
      summary: item.summary ?? "",
      url: item.url,
      source: item.source ?? "Alpha Vantage",
      sentimentScore: item.overall_sentiment_score ? Number(item.overall_sentiment_score) : null,
      publishedAt: parseAvTimestamp(item.time_published),
    }));
  } catch (err) {
    console.error(`Alpha Vantage news failed for ${symbol}:`, err);
    return [];
  }
}

export async function fetchPriceTrend(symbol: string): Promise<PriceTrend | null> {
  try {
    const data = await avFetch<{ "Time Series (Daily)"?: Record<string, Record<string, string>> }>({
      function: "TIME_SERIES_DAILY",
      symbol,
    });
    const series = data["Time Series (Daily)"];
    if (!series) return null;

    const dates = Object.keys(series).sort().reverse(); // newest first
    if (!dates.length) return null;

    const closeOf = (d: string) => Number(series[d]["4. close"]);
    const latest = closeOf(dates[0]);
    const sevenAgo = dates[6] ? closeOf(dates[6]) : null;
    const thirtyAgo = dates[21] ? closeOf(dates[21]) : null; // ~22 trading days ≈ 30 calendar days

    return {
      changePct7d: sevenAgo ? ((latest - sevenAgo) / sevenAgo) * 100 : null,
      changePct30d: thirtyAgo ? ((latest - thirtyAgo) / thirtyAgo) * 100 : null,
    };
  } catch (err) {
    console.error(`Alpha Vantage trend failed for ${symbol}:`, err);
    return null;
  }
}
