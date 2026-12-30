import assert from "node:assert/strict";
import { it } from "node:test";
import { rankDips } from "./dip-list";
import type { DipScanRow } from "./dip-scan";

const row = (ticker: string, drawdownPct: number, avg200: number) =>
  ({ ticker, name: ticker, price: 100 - drawdownPct, drawdownPct, longTerm: { high: 100, avg200 } }) as DipScanRow;

it("puts BUYs first, then what's owned, then the rest by size of drop, and leaves out small dips", () => {
  const r = rankDips([row("DOWN", 60, 90), row("OWNED", 20, 50), row("BUY1", 17, 50), row("SMALL", 5, 50), row("DOWN2", 30, 90)], ["OWNED"]);
  assert.deepEqual(r.map((x) => `${x.row.ticker} ${x.label}`), ["BUY1 BUY", "OWNED HOLD", "DOWN WAIT", "DOWN2 WAIT"]);
});
