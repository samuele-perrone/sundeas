import { dipLabel, type DipLabel } from "./buy-rule";
import { DIP_THRESHOLD } from "./dip";
import type { DipScanRow } from "./dip-scan";

/** "Today's dips", ranked and labelled the same way on the Dip finder page, in the email and in Telegram. */
export interface RankedDip { row: DipScanRow; label: DipLabel }

const ORDER: Record<DipLabel, number> = { BUY: 0, HOLD: 1, WAIT: 2 };

export function rankDips(rows: DipScanRow[], owned: string[]): RankedDip[] {
  return rows
    .filter((r) => r.drawdownPct >= DIP_THRESHOLD)
    .map((row) => ({ row, label: dipLabel(row, owned) }))
    .sort((a, b) => ORDER[a.label] - ORDER[b.label] || b.row.drawdownPct - a.row.drawdownPct);
}
