import type { SupabaseClient } from "@supabase/supabase-js";
import { DIP_THRESHOLD, type DipVerdict } from "@/lib/research/dip";
import type { DipScanRow } from "@/lib/research/dip-scan";
import { getTickerRead } from "@/lib/research/read";
import { combine, type Signal } from "@/lib/research/signals";

/**
 * The Dip finder section of the morning email: the best-looking dips from that morning's scan
 * (07:30), each with the full news-led check (the same cached read the Dip finder page shows),
 * plus a short list of the ones still falling.
 */

export interface DipDigestItem {
  ticker: string;
  name: string;
  drawdownPct: number;
  revenueGrowthYoY: number | null;
  verdict: DipVerdict;
  title: string;
  explanation: string;
  upside: string | null;
  risks: string | null;
  news: Signal | null;
  newsReason: string | null;
  trend: Signal;
  trendReason: string;
  overallLabel: string;
}

export interface DipDigest {
  scannedOn: string;
  items: DipDigestItem[];
  stillFalling: { ticker: string; name: string; drawdownPct: number }[];
}

const CHECKED = 3; // full checks (one AI call each, cached for the day)

export async function loadDipDigest(admin: SupabaseClient): Promise<DipDigest | null> {
  const { data: last } = await admin.from("dip_scans").select("scanned_on").order("scanned_on", { ascending: false }).limit(1).maybeSingle();
  if (!last) return null;
  const { data: rows } = await admin.from("dip_scans").select("data").eq("scanned_on", last.scanned_on);
  const dips = (rows ?? []).map((r) => r.data as DipScanRow).filter((d) => d.drawdownPct >= DIP_THRESHOLD);

  const trendOf = (d: DipScanRow): Signal => d.trend ?? (d.preVerdict === "avoid" ? "sell" : d.stillFalling ? "neutral" : "buy");
  const ORDER = { "both-buy": 0, mixed: 1, pending: 2, "both-sell": 3 } as const;
  const overall = (d: DipScanRow) => combine(d.newsSignal ?? null, trendOf(d)).overall;
  // Best first: both signals say buy, then the strongest single buy signal.
  const recovering = dips
    .filter((d) => overall(d) !== "both-sell" && (d.newsSignal === "buy" || trendOf(d) === "buy"))
    .sort((a, b) => ORDER[overall(a)] - ORDER[overall(b)] || b.drawdownPct - a.drawdownPct);
  const stillFalling = dips
    .filter((d) => overall(d) === "both-sell" || (d.preVerdict === "avoid" && d.newsSignal !== "buy"))
    .sort((a, b) => b.drawdownPct - a.drawdownPct)
    .slice(0, 5)
    .map((d) => ({ ticker: d.ticker, name: d.name, drawdownPct: d.drawdownPct }));

  const items: DipDigestItem[] = [];
  for (const d of recovering.slice(0, CHECKED)) {
    const hint = d.newsSignal ? { signal: d.newsSignal, reason: d.newsReason ?? "" } : null;
    const read = await getTickerRead(d.ticker, d.ticker, d.ticker, hint); // US tickers: display = Alpha Vantage symbol
    const ok = read && !("error" in read) ? read : null;
    items.push({
      ticker: d.ticker,
      name: d.name,
      drawdownPct: ok?.dip.drawdownPct ?? d.drawdownPct,
      revenueGrowthYoY: d.revenueGrowthYoY,
      verdict: ok?.dip.verdict ?? "wait",
      title: ok?.dip.title ?? "Starting to recover: news not checked",
      explanation: ok?.dip.explanation ?? "The news check couldn't run this morning; open it on the Dip finder page.",
      upside: ok?.upside ?? null,
      risks: ok?.risks ?? null,
      news: d.newsSignal ?? null,
      newsReason: d.newsReason ?? null,
      trend: trendOf(d),
      trendReason: d.trendReason ?? "",
      overallLabel: combine(d.newsSignal ?? null, trendOf(d)).label,
    });
  }
  return { scannedOn: last.scanned_on, items, stillFalling };
}
