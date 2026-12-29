import type { NewsArticle, PriceTrend } from "./market-data";

const BASE = "https://www.alphavantage.co/query";

// Free tier: max 1 request/second (and 25/day). Calls made faster than that come back
// as HTTP 200 with an "Information" message instead of data, so space them out.
let lastCallAt = 0;
async function throttle() {
  const wait = lastCallAt + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCallAt = Date.now();
}

async function avFetch<T>(params: Record<string, string>, retry = true): Promise<T> {
  const url = new URL(BASE);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("apikey", process.env.ALPHA_VANTAGE_API_KEY!);

  await throttle();
  const res = await fetch(url.toString(), { next: { revalidate: 0 } });
  if (!res.ok) {
    throw new Error(`Alpha Vantage ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  // Still too fast (e.g. the bundler gave another module its own throttle): wait and retry once.
  if (retry && typeof data?.Information === "string" && /per second|spreading out/i.test(data.Information)) {
    await new Promise((r) => setTimeout(r, 2000));
    lastCallAt = Date.now();
    return avFetch<T>(params, false);
  }
  return data;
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

export interface EtfHolding {
  symbol: string;
  name: string;
  weightPct: number;
}

/** Top holdings of a US-listed ETF (London listings return an empty object). Sorted by weight. */
export async function fetchEtfHoldings(symbol: string): Promise<EtfHolding[]> {
  try {
    const data = await avFetch<{
      holdings?: { symbol: string; description: string; weight: string }[];
      Information?: string;
      Note?: string;
    }>({ function: "ETF_PROFILE", symbol });
    if (!data.holdings?.length) {
      const notice = data.Information ?? data.Note;
      if (notice) console.warn(`Alpha Vantage ETF holdings unavailable for ${symbol}: ${notice.slice(0, 120)}`);
      return [];
    }
    return data.holdings
      .map((h) => ({ symbol: h.symbol, name: h.description, weightPct: Number(h.weight) * 100 }))
      .filter((h) => h.symbol && Number.isFinite(h.weightPct))
      .sort((a, b) => b.weightPct - a.weightPct);
  } catch (err) {
    console.error(`Alpha Vantage ETF holdings failed for ${symbol}:`, err);
    return [];
  }
}

export async function fetchPriceTrend(symbol: string): Promise<PriceTrend | null> {
  try {
    const data = await avFetch<{
      "Time Series (Daily)"?: Record<string, Record<string, string>>;
      Information?: string;
      Note?: string;
    }>({
      function: "TIME_SERIES_DAILY",
      // Alpha Vantage uses ".LON" for London listings (e.g. "VWRP.LON"), not Yahoo-style ".L"
      symbol: symbol.replace(/\.L$/, ".LON"),
    });
    const series = data["Time Series (Daily)"];
    if (!series) {
      // Unknown symbols return "Error Message" (expected when probing candidates);
      // quota/rate-limit problems return "Information"/"Note" — worth surfacing.
      const notice = data.Information ?? data.Note;
      if (notice) console.warn(`Alpha Vantage trend unavailable for ${symbol}: ${notice.slice(0, 120)}`);
      return null;
    }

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

/**
 * Daily OHLCV, oldest first: the last ~100 trading days (the free tier's "compact" size).
 * Throws when there's no price data (unknown symbol, rate limit, daily quota) so callers that
 * cache the result (lib/technical/candles.ts) never cache a failure.
 */
export async function fetchDailyCandles(symbol: string): Promise<import("./technical/indicators").Candle[]> {
  const data = await avFetch<{
    "Time Series (Daily)"?: Record<string, Record<string, string>>;
    Information?: string;
    Note?: string;
    "Error Message"?: string;
  }>({ function: "TIME_SERIES_DAILY", symbol: symbol.replace(/\.L$/, ".LON") });
  const series = data["Time Series (Daily)"];
  if (!series) throw new Error((data.Information ?? data.Note ?? data["Error Message"] ?? "No price data").slice(0, 200));
  return Object.entries(series)
    .map(([time, v]) => ({
      time,
      open: Number(v["1. open"]),
      high: Number(v["2. high"]),
      low: Number(v["3. low"]),
      close: Number(v["4. close"]),
      volume: Number(v["5. volume"]),
    }))
    .filter((c) => Number.isFinite(c.close))
    .sort((a, b) => a.time.localeCompare(b.time));
}

/** GBP per 1 unit of `currency`. Throws when unavailable, so callers can cache only real rates. */
export async function fetchGbpRate(currency: string): Promise<number> {
  const data = await avFetch<{ "Realtime Currency Exchange Rate"?: Record<string, string> }>({
    function: "CURRENCY_EXCHANGE_RATE",
    from_currency: currency,
    to_currency: "GBP",
  });
  const rate = Number(data["Realtime Currency Exchange Rate"]?.["5. Exchange Rate"]);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error(`No ${currency} to GBP rate available`);
  return rate;
}
