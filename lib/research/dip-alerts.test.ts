import assert from "node:assert/strict";
import { it } from "node:test";
import { alertMessages, nextStreak, strongChanges, withQuote, type AlertState } from "./dip-alerts";
import { rankDips } from "./dip-list";
import type { DipScanRow } from "./dip-scan";

const row = (ticker: string, trend: DipScanRow["trend"], newsSignal: DipScanRow["newsSignal"], extra: Partial<DipScanRow> = {}) =>
  ({ ticker, name: ticker, price: 80, dayChangePct: 0, return5d: 0, high52w: 100, low52w: 50, drawdownPct: 20, trend, newsSignal, preVerdict: "wait", stillFalling: false, ...extra }) as DipScanRow;
const now = new Date("2026-12-30T16:00:00Z");
const state = (ticker: string, overall: AlertState["overall"], streak = 1, alerted: string | null = null, alerted_at: string | null = null): AlertState => ({ ticker, overall, streak, alerted, alerted_at });
const changed = (rows: DipScanRow[], s: AlertState[], moved = rows.map((r) => r.ticker)) =>
  strongChanges(rankDips(rows), s, new Set(moved), now).map((d) => d.row.ticker);

it("alerts only on the second check in a row that agrees", () => {
  const rows = [row("A", "buy", "buy"), row("B", "sell", "sell"), row("C", "buy", "neutral"), row("D", "buy", "buy"), row("E", "buy", "buy"), row("F", "buy", "buy")];
  const s = [state("A", "mixed"), state("B", "both-sell"), state("C", "mixed"), state("D", "both-buy"), state("E", "both-buy", 2)];
  assert.deepEqual(changed(rows, s).sort(), ["B", "D"]); // A and F: first sighting; E: already past it
});

it("doesn't count a check with no new price", () => {
  assert.deepEqual(changed([row("A", "buy", "buy")], [state("A", "both-buy")], []), []);
  assert.equal(nextStreak(state("A", "both-buy"), "both-buy", false), 1);
  assert.equal(nextStreak(state("A", "both-buy", 2), "mixed", true), 1);
});

it("doesn't repeat a verdict that flickers, but does send the opposite one or an old one", () => {
  const rows = [row("A", "buy", "buy")];
  assert.deepEqual(changed(rows, [state("A", "both-buy", 1, "both-buy", "2026-12-29T16:00:00Z")]), []);
  assert.deepEqual(changed(rows, [state("A", "both-buy", 1, "both-sell", "2026-12-29T16:00:00Z")]), ["A"]);
  assert.deepEqual(changed(rows, [state("A", "both-buy", 1, "both-buy", "2026-12-20T16:00:00Z")]), ["A"]);
});

it("updates the drop, the week's move and the trend from a live price", () => {
  const r = withQuote(row("A", "neutral", "buy", { return5d: 1 }), { price: 84, dayChangePct: 5 });
  assert.equal(r.drawdownPct, 16);
  assert.ok(Math.abs(r.return5d! - 6.05) < 1e-9);
  assert.equal(r.trend, "buy");
  assert.equal(withQuote(row("A", "neutral", "buy"), { price: 49, dayChangePct: -8 }).low52w, 49);
});

it("escapes text, carries the disclaimer and splits long lists under Telegram's limit", () => {
  const many = Array.from({ length: 40 }, (_, i) => row(`T${i}`, "buy", "buy", { newsReason: "<b>AT&T</b> ".repeat(8) }));
  const msgs = alertMessages(rankDips(many), "https://sundeas.com", "Dip finder");
  assert.ok(msgs.length > 1 && msgs.every((m) => m.length <= 4096));
  assert.ok(msgs[0].includes("&lt;b&gt;AT&amp;T"));
  assert.ok(msgs.at(-1)!.includes("This is not financial advice."));
});
