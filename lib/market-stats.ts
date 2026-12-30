/**
 * Price statistics for any index, fund, share, commodity or currency, for the Telegram bot's questions.
 * Source: Yahoo Finance's chart endpoint, which is free but unofficial, so every caller must cope with it failing.
 */

export interface Day { date: string; close: number }

const HOSTS = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];
const pct = (from: number, to: number) => (to / from - 1) * 100;
const f = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;

/** Plain statistics from daily closes, oldest first. Lines are left out when there isn't enough history. */
export function describe(days: Day[]): string[] {
  const c = days.map((d) => d.close);
  const n = c.length;
  if (n < 6) return ["Not enough price history for statistics."];
  const last = c[n - 1];
  const lines: string[] = [];
  const spans: [string, number][] = [["1 day", 1], ["1 week", 5], ["1 month", 21], ["3 months", 63], ["6 months", 126], ["1 year", 252], ["3 years", 756]];
  lines.push(`Change: ${spans.filter(([, k]) => n > k).map(([label, k]) => `${label} ${f(pct(c[n - 1 - k], last))}`).join(", ")}`);
  const years = (Date.parse(days[n - 1].date) - Date.parse(days[0].date)) / (365.25 * 864e5);
  if (years >= 1.5) {
    lines.push(`Since ${days[0].date}: ${f(pct(c[0], last))} in total, ${f(((last / c[0]) ** (1 / years) - 1) * 100)} a year on average`);
  }
  const year = c.slice(-252);
  const high = Math.max(...year);
  const low = Math.min(...year);
  const below = -pct(high, last);
  lines.push(`Now ${below.toFixed(1)}% below its 1-year high and ${pct(low, last).toFixed(1)}% above its 1-year low`);

  const daily = c.slice(1).map((x, i) => Math.log(x / c[i])).slice(-252);
  const mean = daily.reduce((s, x) => s + x, 0) / daily.length;
  const vol = Math.sqrt(daily.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, daily.length - 1)) * Math.sqrt(252) * 100;
  lines.push(`Typical yearly swing (volatility, last year): ${vol.toFixed(1)}%`);

  let peak = c[0];
  let worst = 0;
  let worstDate = days[0].date;
  c.forEach((x, i) => {
    peak = Math.max(peak, x);
    if (pct(peak, x) < worst) [worst, worstDate] = [pct(peak, x), days[i].date];
  });
  lines.push(`Biggest fall from a peak in this period: ${worst.toFixed(1)}% (bottomed ${worstDate})`);

  if (n > 504) {
    const held = c.slice(0, -252).map((x, i) => pct(x, c[i + 252]));
    lines.push(`Held for any 1 year in this period: ended higher ${((held.filter((x) => x > 0).length / held.length) * 100).toFixed(0)}% of the time; worst ${f(Math.min(...held))}, best ${f(Math.max(...held))} (only 5 years of overlapping periods, so it mostly reflects how these years went)`);
    // Earlier times it was about this far below its yearly high. Each occasion counts once (the next starts
    // after the 3 months are over): counting every day would make a few drops look like strong evidence.
    const after: number[] = [];
    for (let i = 251; i + 63 < n; i++) {
      const d = -pct(Math.max(...c.slice(i - 251, i + 1)), c[i]);
      if (Math.abs(d - below) > Math.max(2, below * 0.2)) continue;
      after.push(pct(c[i], c[i + 63]));
      i += 62;
    }
    if (after.length >= 3) {
      lines.push(`Separate past occasions it was about this far below its 1-year high: ${after.length}; it was higher 3 months later on ${after.filter((x) => x > 0).length} of them (a small sample, so weak evidence)`);
    }
  }
  return lines;
}

async function yahoo<T>(path: string): Promise<{ status: number; body: T | null }> {
  let status = 0;
  for (const host of HOSTS) {
    const res = await fetch(host + path, { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store", signal: AbortSignal.timeout(10000) }).catch(() => null);
    status = res?.status ?? 0;
    if (res?.ok || status === 404) return { status, body: (await res!.json().catch(() => null)) as T | null };
  }
  return { status, body: null };
}

interface Chart {
  chart: { result: { meta: { symbol: string; currency?: string; longName?: string; shortName?: string; instrumentType?: string; regularMarketPrice: number; regularMarketTime: number; gmtoffset?: number }; timestamp?: number[]; indicators: { quote: { close?: (number | null)[] }[]; adjclose?: { adjclose?: (number | null)[] }[] } }[] | null };
}

/** Statistics for one symbol as text, or suggestions of similar symbols when it doesn't exist. */
export async function marketStats(symbol: string): Promise<{ text: string; found: boolean; type: string | null }> {
  if (!/^[A-Za-z0-9.^=-]{1,20}$/.test(symbol)) return { text: `${symbol}: not a valid symbol`, found: false, type: null };
  const { status, body } = await yahoo<Chart>(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d`);
  const r = body?.chart.result?.[0];
  if (!r?.timestamp?.length) {
    if (status !== 404 && !r) return { text: `${symbol}: price data is unavailable right now`, found: false, type: null };
    const s = await yahoo<{ quotes?: { symbol: string; longname?: string; shortname?: string; quoteType?: string; exchDisp?: string }[] }>(`/v1/finance/search?q=${encodeURIComponent(symbol)}&quotesCount=6&newsCount=0`);
    const options = (s.body?.quotes ?? []).map((q) => `${q.symbol} (${q.longname ?? q.shortname ?? "?"}, ${q.quoteType ?? ""} ${q.exchDisp ?? ""})`);
    return { text: `${symbol}: not found.${options.length ? ` Similar: ${options.join("; ")}` : ""}`, found: false, type: null };
  }
  // Adjusted closes include dividends for funds and shares; indexes have none to add.
  const closes = r.indicators.adjclose?.[0]?.adjclose ?? r.indicators.quote[0].close ?? [];
  const days = r.timestamp.flatMap((t, i): Day[] => (closes[i] ? [{ date: new Date(t * 1000).toISOString().slice(0, 10), close: closes[i]! }] : []));
  const type = r.meta.instrumentType ?? null;
  const currency = r.meta.currency === "GBp" ? "pence (GBp)" : r.meta.currency ?? "";
  return {
    found: true,
    type,
    text: [
      `${r.meta.symbol}: ${r.meta.longName ?? r.meta.shortName ?? ""} (${type ?? "unknown type"})`,
      `Latest ${r.meta.regularMarketPrice} ${type === "INDEX" ? "points" : currency} at ${new Date(r.meta.regularMarketTime * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`,
      ...describe(days),
      type === "INDEX" ? "Index figures leave out dividends." : "Changes include dividends.",
    ].join("\n"),
  };
}

/** Daily closes including dividends, oldest first, dated in the exchange's own time zone. Empty when unavailable. */
export async function history(symbol: string, range: "1y" | "5y"): Promise<Day[]> {
  return (await load(symbol, range)).days;
}

async function load(symbol: string, range: "1y" | "5y"): Promise<{ days: Day[]; type: string | null }> {
  const { body } = await yahoo<Chart>(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`);
  const r = body?.chart.result?.[0];
  const closes = r?.indicators.adjclose?.[0]?.adjclose ?? r?.indicators.quote[0].close ?? [];
  const days = (r?.timestamp ?? []).flatMap((t, i): Day[] =>
    closes[i] ? [{ date: new Date((t + (r!.meta.gmtoffset ?? 0)) * 1000).toISOString().slice(0, 10), close: closes[i]! }] : []
  );
  return { days, type: r?.meta.instrumentType ?? null };
}

export interface PriceTrend1y { date: string; price: number; high: number; avg200: number; type: string | null }

/** Latest price and day, highest close of the year and the 200-day average. Null with under 200 days of prices. */
export async function longTerm(symbol: string): Promise<PriceTrend1y | null> {
  const { days, type } = await load(symbol, "1y");
  if (days.length < 200) return null;
  const c = days.map((d) => d.close);
  return { date: days.at(-1)!.date, price: c.at(-1)!, high: Math.max(...c), avg200: c.slice(-200).reduce((s, x) => s + x, 0) / 200, type };
}
