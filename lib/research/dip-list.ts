import { DIP_THRESHOLD } from "./dip";
import type { DipScanRow } from "./dip-scan";
import { combine, type Overall, type Signal } from "./signals";

/** "Today's dips", ranked the same way on the Dip finder page and in the email. */
export interface RankedDip {
  row: DipScanRow;
  news: Signal | null;
  trend: Signal;
  overall: Overall;
  label: string;
}

const ORDER: Record<Overall, number> = { "both-buy": 0, mixed: 1, pending: 2, "both-sell": 3 };

export function rankDips(rows: DipScanRow[]): RankedDip[] {
  return rows
    .filter((r) => r.drawdownPct >= DIP_THRESHOLD)
    .map((row) => {
      // Rows scanned before the price-trend signal existed fall back to the old status.
      const trend = row.trend ?? (row.preVerdict === "avoid" ? "sell" : row.stillFalling ? "neutral" : "buy");
      const news = row.newsSignal ?? null;
      return { row, news, trend, ...combine(news, trend) };
    })
    .sort((a, b) => ORDER[a.overall] - ORDER[b.overall] || b.row.drawdownPct - a.row.drawdownPct);
}
