import assert from "node:assert/strict";
import { it } from "node:test";
import { rankDips } from "./dip-list";
import type { DipScanRow } from "./dip-scan";

const row = (ticker: string, drawdownPct: number, trend: DipScanRow["trend"], newsSignal?: DipScanRow["newsSignal"]) =>
  ({ ticker, name: ticker, drawdownPct, trend, newsSignal, preVerdict: "wait", stillFalling: false }) as DipScanRow;

it("ranks both-buy first, then mixed by size of drop, both-sell last, and drops small dips", () => {
  const r = rankDips([row("AMD", 31, "sell", "sell"), row("JPM", 20, "buy", "neutral"), row("MSFT", 17, "buy", "buy"), row("MSTR", 68, "buy", "sell"), row("KO", 5, "buy", "buy")]);
  assert.deepEqual(r.map((x) => x.row.ticker), ["MSFT", "MSTR", "JPM", "AMD"]);
  assert.equal(r[0].overall, "both-buy");
});
