import type { NewsArticle, PriceTrend } from "./market-data";

const BASE = "https://finnhub.io/api/v1";

async function finnhubFetch<T>(
  path: string,
  params: Record<string, string>,
  retries = 2
): Promise<T> {
  const url = new URL(`${BASE}${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("token", process.env.FINNHUB_API_KEY!);

  const res = await fetch(url.toString(), { next: { revalidate: 0 } });
  if (res.status === 429 && retries > 0) {
    await new Promise((r) => setTimeout(r, 2000));
    return finnhubFetch<T>(path, params, retries - 1);
  }
  if (!res.ok) {
    throw new Error(`Finnhub ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

interface FinnhubNewsItem {
  headline: string;
  summary: string;
  url: string;
  source: string;
  datetime: number; // unix seconds
}

export async function fetchCompanyNews(
  symbol: string,
  fromDate: string,
  toDate: string
): Promise<NewsArticle[]> {
  try {
    const data = await finnhubFetch<FinnhubNewsItem[]>("/company-news", {
      symbol,
      from: fromDate,
      to: toDate,
    });
    return (data ?? [])
      .filter((item) => item.headline && item.url)
      .map((item) => ({
        headline: item.headline,
        summary: item.summary ?? "",
        url: item.url,
        source: item.source ?? "Finnhub",
        sentimentScore: null, // not available on Finnhub's free company-news endpoint
        publishedAt: new Date(item.datetime * 1000).toISOString(),
      }));
  } catch (err) {
    console.error(`Finnhub news failed for ${symbol}:`, err);
    return [];
  }
}

interface FinnhubCandles {
  c: number[]; // close prices
  s: string; // status: "ok" | "no_data"
}

export async function fetchPriceTrend(symbol: string): Promise<PriceTrend | null> {
  try {
    const to = Math.floor(Date.now() / 1000);
    const from = to - 32 * 24 * 60 * 60;
    const data = await finnhubFetch<FinnhubCandles>("/stock/candle", {
      symbol,
      resolution: "D",
      from: String(from),
      to: String(to),
    });
    if (data.s !== "ok" || !data.c?.length) return null;

    const latest = data.c[data.c.length - 1];
    const sevenAgoIdx = Math.max(0, data.c.length - 7);
    const sevenAgo = data.c[sevenAgoIdx];
    const thirtyAgo = data.c[0];

    return {
      changePct7d: sevenAgo ? ((latest - sevenAgo) / sevenAgo) * 100 : null,
      changePct30d: thirtyAgo ? ((latest - thirtyAgo) / thirtyAgo) * 100 : null,
    };
  } catch (err) {
    console.error(`Finnhub trend failed for ${symbol}:`, err);
    return null;
  }
}

/** Latest general market headlines (free tier: ~100 items covering roughly the last day). */
export async function fetchMarketNews(): Promise<NewsArticle[]> {
  try {
    const data = await finnhubFetch<FinnhubNewsItem[]>("/news", { category: "general" });
    return (data ?? [])
      .filter((item) => item.headline && item.url)
      .map((item) => ({
        headline: item.headline,
        summary: item.summary ?? "",
        url: item.url,
        source: item.source ?? "Finnhub",
        sentimentScore: null,
        publishedAt: new Date(item.datetime * 1000).toISOString(),
      }));
  } catch (err) {
    console.error("Finnhub market news failed:", err);
    return [];
  }
}
