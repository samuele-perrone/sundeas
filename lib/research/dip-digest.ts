import type { SupabaseClient } from "@supabase/supabase-js";
import type { DipVerdict } from "@/lib/research/dip";
import { rankDips } from "@/lib/research/dip-list";
import type { DipScanRow } from "@/lib/research/dip-scan";
import { getTickerRead } from "@/lib/research/read";
import type { Overall, Signal } from "@/lib/research/signals";

/**
 * The Dip finder section of the morning email: every dip from the latest scan with its two signals
 * (same list as the page), then the full news-led check for the best three.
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
  /** Every dip with its two signals, same order as the Dip finder page. */
  list: { ticker: string; name: string; drawdownPct: number; news: Signal | null; trend: Signal; overall: Overall; label: string }[];
}

const CHECKED = 3; // full checks (one AI call each, cached for the day)

export async function loadDipDigest(admin: SupabaseClient): Promise<DipDigest | null> {
  const { data: last } = await admin.from("dip_scans").select("scanned_on").order("scanned_on", { ascending: false }).limit(1).maybeSingle();
  if (!last) return null;
  const { data: rows } = await admin.from("dip_scans").select("data").eq("scanned_on", last.scanned_on);
  const list = rankDips((rows ?? []).map((r) => r.data as DipScanRow));
  // Worth a closer look: at least one Buy and no Sell.
  const best = list.filter((d) => (d.news === "buy" || d.trend === "buy") && d.news !== "sell" && d.trend !== "sell");

  const items: DipDigestItem[] = [];
  for (const { row: d, news, trend, label } of best.slice(0, CHECKED)) {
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
      news,
      newsReason: d.newsReason ?? null,
      trend,
      trendReason: d.trendReason ?? "",
      overallLabel: label,
    });
  }
  return {
    scannedOn: last.scanned_on,
    items,
    list: list.map(({ row, news, trend, overall, label }) => ({ ticker: row.ticker, name: row.name, drawdownPct: row.drawdownPct, news, trend, overall, label })),
  };
}
