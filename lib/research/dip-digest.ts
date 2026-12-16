import type { SupabaseClient } from "@supabase/supabase-js";
import { DIP_THRESHOLD, type DipVerdict } from "@/lib/research/dip";
import type { DipScanRow } from "@/lib/research/dip-scan";
import { getTickerRead } from "@/lib/research/read";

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

  const recovering = dips.filter((d) => !d.stillFalling && d.preVerdict !== "avoid").sort((a, b) => b.drawdownPct - a.drawdownPct);
  const stillFalling = dips
    .filter((d) => d.preVerdict === "avoid")
    .sort((a, b) => b.drawdownPct - a.drawdownPct)
    .slice(0, 5)
    .map((d) => ({ ticker: d.ticker, name: d.name, drawdownPct: d.drawdownPct }));

  const items: DipDigestItem[] = [];
  for (const d of recovering.slice(0, CHECKED)) {
    const read = await getTickerRead(d.ticker, d.ticker, d.ticker); // US tickers: display = Alpha Vantage symbol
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
    });
  }
  return { scannedOn: last.scanned_on, items, stillFalling };
}
