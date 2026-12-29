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
  toDate: string,
  strict = false // throw instead of returning [], for results that get cached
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
    if (strict) throw err;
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

/** Latest market headlines. "general" (CNBC/Reuters, ~100 items ≈ the last day) or "merger" (deals, stakes). */
export async function fetchMarketNews(category: "general" | "merger" = "general"): Promise<NewsArticle[]> {
  try {
    const data = await finnhubFetch<FinnhubNewsItem[]>("/news", { category });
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
    console.error(`Finnhub ${category} news failed:`, err);
    return [];
  }
}

// ---- Company research (free tier, US listings; return null when unavailable) ----

async function safe<T>(path: string, params: Record<string, string>): Promise<T | null> {
  try {
    return await finnhubFetch<T>(path, params);
  } catch (err) {
    // 403 = not on the free tier / not a US listing. Anything else (rate limit, network) is thrown,
    // so a temporary failure is never cached as "no data".
    if (err instanceof Error && err.message.startsWith("Finnhub 403")) return null;
    throw err;
  }
}

export interface CompanyResearch {
  profile: { name: string; industry: string; marketCapM: number | null; exchange: string } | null;
  analysts: { period: string; strongBuy: number; buy: number; hold: number; sell: number; strongSell: number }[];
  nextEarnings: { date: string; epsEstimate: number | null; revenueEstimate: number | null } | null;
  lastEarnings: { period: string; actual: number | null; estimate: number | null; surprisePercent: number | null }[];
  metrics: {
    high52w: number | null;
    high52wDate: string | null;
    low52w: number | null;
    peTTM: number | null;
    beta: number | null;
    revenueGrowthYoY: number | null;
    epsGrowthYoY: number | null;
    return5d: number | null;
    return13w: number | null;
  } | null;
  quote: { price: number; dayChangePct: number | null } | null;
  insiderMspr3m: number | null; // Finnhub monthly share purchase ratio, summed over the last 3 months (−100..100 each)
}

export async function fetchCompanyResearch(symbol: string): Promise<CompanyResearch> {
  const today = new Date().toISOString().slice(0, 10);
  const in120 = new Date(Date.now() + 120 * 864e5).toISOString().slice(0, 10);
  const ago120 = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
  const [profile, recs, cal, earnings, metric, insider, quote] = await Promise.all([
    safe<{ name?: string; finnhubIndustry?: string; marketCapitalization?: number; exchange?: string }>("/stock/profile2", { symbol }),
    safe<{ period: string; strongBuy: number; buy: number; hold: number; sell: number; strongSell: number }[]>("/stock/recommendation", { symbol }),
    safe<{ earningsCalendar?: { date: string; epsEstimate: number | null; revenueEstimate: number | null }[] }>("/calendar/earnings", { symbol, from: today, to: in120 }),
    safe<{ period: string; actual: number | null; estimate: number | null; surprisePercent: number | null }[]>("/stock/earnings", { symbol }),
    safe<{ metric?: Record<string, number | null> }>("/stock/metric", { symbol, metric: "all" }),
    safe<{ data?: { year: number; month: number; mspr: number }[] }>("/stock/insider-sentiment", { symbol, from: ago120, to: today }),
    safe<{ c?: number; dp?: number | null }>("/quote", { symbol }),
  ]);
  const m = metric?.metric ?? null;
  const upcoming = (cal?.earningsCalendar ?? []).filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const insiderRows = (insider?.data ?? []).slice(-3);
  return {
    profile: profile?.name
      ? { name: profile.name, industry: profile.finnhubIndustry ?? "", marketCapM: profile.marketCapitalization ?? null, exchange: profile.exchange ?? "" }
      : null,
    analysts: (recs ?? []).slice(0, 3),
    nextEarnings: upcoming[0] ? { date: upcoming[0].date, epsEstimate: upcoming[0].epsEstimate, revenueEstimate: upcoming[0].revenueEstimate } : null,
    lastEarnings: (earnings ?? []).slice(0, 4),
    metrics: m
      ? {
          ...yearlyRange(m, quote?.c),
          high52wDate: (m["52WeekHighDate"] as unknown as string) ?? null,
          peTTM: m["peTTM"] ?? null,
          beta: m["beta"] ?? null,
          revenueGrowthYoY: m["revenueGrowthTTMYoy"] ?? null,
          epsGrowthYoY: m["epsGrowthTTMYoy"] ?? null,
          return5d: m["5DayPriceReturnDaily"] ?? null,
          return13w: m["13WeekPriceReturnDaily"] ?? null,
        }
      : null,
    quote: quote?.c ? { price: quote.c, dayChangePct: quote.dp ?? null } : null,
    insiderMspr3m: insiderRows.length ? insiderRows.reduce((s, r) => s + r.mspr, 0) : null,
  };
}

/**
 * Finnhub gives some foreign companies' yearly range in their home currency (Novo Nordisk: kroner)
 * while the quote is in dollars. A price under half its own yearly low can't be real: drop the range.
 */
function yearlyRange(m: Record<string, number | null>, price: number | undefined) {
  const high = m["52WeekHigh"] ?? null;
  const low = m["52WeekLow"] ?? null;
  return price && low && price < low * 0.5 ? { high52w: null, low52w: null } : { high52w: high, low52w: low };
}

/** Just the latest price (1 call), for the 4-hourly check. */
export async function fetchQuote(symbol: string): Promise<CompanyResearch["quote"]> {
  const q = await safe<{ c?: number; dp?: number | null }>("/quote", { symbol });
  return q?.c ? { price: q.c, dayChangePct: q.dp ?? null } : null;
}

/** The 3 calls the daily dip scan needs (quote, key numbers, analysts), vs 7 for a full research fetch. */
export async function fetchDipBasics(symbol: string): Promise<Pick<CompanyResearch, "quote" | "metrics" | "analysts">> {
  const [quote, metric, recs] = await Promise.all([
    safe<{ c?: number; dp?: number | null }>("/quote", { symbol }),
    safe<{ metric?: Record<string, number | null> }>("/stock/metric", { symbol, metric: "all" }),
    safe<CompanyResearch["analysts"]>("/stock/recommendation", { symbol }),
  ]);
  const m = metric?.metric ?? null;
  return {
    quote: quote?.c ? { price: quote.c, dayChangePct: quote.dp ?? null } : null,
    analysts: (recs ?? []).slice(0, 1),
    metrics: m
      ? {
          ...yearlyRange(m, quote?.c),
          high52wDate: (m["52WeekHighDate"] as unknown as string) ?? null,
          peTTM: m["peTTM"] ?? null,
          beta: m["beta"] ?? null,
          revenueGrowthYoY: m["revenueGrowthTTMYoy"] ?? null,
          epsGrowthYoY: m["epsGrowthTTMYoy"] ?? null,
          return5d: m["5DayPriceReturnDaily"] ?? null,
          return13w: m["13WeekPriceReturnDaily"] ?? null,
        }
      : null,
  };
}
