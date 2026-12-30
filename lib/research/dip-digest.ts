import type { SupabaseClient } from "@supabase/supabase-js";
import { newsLine, trendLine, type DipLabel } from "@/lib/research/buy-rule";
import { rankDips } from "@/lib/research/dip-list";
import type { DipScanRow } from "@/lib/research/dip-scan";
import { getTickerRead } from "@/lib/research/read";
import { ownedTickers } from "@/lib/research/telegram-account";

/**
 * The Dip finder section of the morning email: every dip from the latest scan with its label (same list and
 * rule as the page and Telegram), then the full check for up to three BUYs.
 */

export interface DipDigestItem {
  ticker: string;
  name: string;
  trend: string;
  news: string;
  revenueGrowthYoY: number | null;
  redFlags: string[];
  upside: string | null;
  risks: string | null;
}

export interface DipDigest {
  scannedOn: string;
  items: DipDigestItem[];
  list: { ticker: string; name: string; label: DipLabel; trend: string; news: string }[];
}

const CHECKED = 3; // full checks (one AI call each, cached for the day)

export async function loadDipDigest(admin: SupabaseClient): Promise<DipDigest | null> {
  const { data: last } = await admin.from("dip_scans").select("scanned_on").order("scanned_on", { ascending: false }).limit(1).maybeSingle();
  if (!last) return null;
  const { data: rows } = await admin.from("dip_scans").select("data").eq("scanned_on", last.scanned_on);
  const list = rankDips((rows ?? []).map((r) => r.data as DipScanRow), await ownedTickers(admin));

  const items: DipDigestItem[] = [];
  for (const { row: d } of list.filter((x) => x.label === "BUY").slice(0, CHECKED)) {
    const read = await getTickerRead(d.ticker, d.ticker, d.ticker, d); // US tickers: display = Alpha Vantage symbol
    const ok = read && !("error" in read) ? read : null;
    items.push({
      ticker: d.ticker,
      name: d.name,
      trend: trendLine(d.price, d.longTerm),
      news: newsLine(d.newsSignal, d.newsReason),
      revenueGrowthYoY: d.revenueGrowthYoY,
      redFlags: ok?.dip.redFlags ?? [],
      upside: ok?.upside ?? null,
      risks: ok?.risks ?? null,
    });
  }
  return {
    scannedOn: last.scanned_on,
    items,
    list: list.map(({ row, label }) => ({ ticker: row.ticker, name: row.name, label, trend: trendLine(row.price, row.longTerm), news: newsLine(row.newsSignal, row.newsReason) })),
  };
}
