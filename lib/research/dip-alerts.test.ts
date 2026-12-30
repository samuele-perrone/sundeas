import assert from "node:assert/strict";
import { it } from "node:test";
import { alertMessages, newBuys, nextStreak, withQuote, type AlertState } from "./dip-alerts";
import type { DipScanRow } from "./dip-scan";
import { passesRule } from "./telegram-verdict";

const up = { high: 100, avg200: 70 }; // at 80: a 20% dip, above its average
const row = (ticker: string, extra: Partial<DipScanRow> = {}) =>
  ({ ticker, name: ticker, price: 80, dayChangePct: 0, return5d: 0, high52w: 100, low52w: 50, drawdownPct: 20, trend: "neutral", newsSignal: "sell", longTerm: up, preVerdict: "wait", stillFalling: false, ...extra }) as DipScanRow;
const now = new Date("2026-12-30T16:00:00Z");
const state = (ticker: string, overall: string, streak = 1, alerted: string | null = null, alerted_at: string | null = null): AlertState => ({ ticker, overall, streak, alerted, alerted_at });
const changed = (rows: DipScanRow[], s: AlertState[], moved = rows.map((r) => r.ticker)) => newBuys(rows, s, new Set(moved), now).map((r) => r.ticker);

it("passes only a 15% dip that is still above its 200-day average", () => {
  assert.equal(passesRule(85, up), true);
  assert.equal(passesRule(86, up), false); // not a big enough dip
  assert.equal(passesRule(80, { high: 100, avg200: 80 }), false); // no longer an uptrend
  assert.equal(passesRule(80, undefined), false);
});

it("alerts only on the second check in a row that passes, whatever the news", () => {
  const rows = [row("A"), row("B", { longTerm: { high: 100, avg200: 90 } }), row("D"), row("E"), row("F"), row("G")];
  const s = [state("A", "none"), state("B", "rule-buy"), state("D", "rule-buy"), state("E", "rule-buy", 2), state("G", "both-buy", 1)];
  assert.deepEqual(changed(rows, s), ["D"]); // A, F: first sighting; B: fails the rule; E: already past it; G: old rule's state
});

it("doesn't count a check with no new price", () => {
  assert.deepEqual(changed([row("A")], [state("A", "rule-buy")], []), []);
  assert.equal(nextStreak(state("A", "rule-buy"), "rule-buy", false), 1);
  assert.equal(nextStreak(state("A", "rule-buy", 2), "none", true), 1);
});

it("sends one alert per company per holding period", () => {
  assert.deepEqual(changed([row("A")], [state("A", "rule-buy", 1, "rule-buy", "2026-11-01T16:00:00Z")]), []);
  assert.deepEqual(changed([row("A")], [state("A", "rule-buy", 1, "rule-buy", "2026-09-01T16:00:00Z")]), ["A"]);
  assert.deepEqual(changed([row("A")], [state("A", "rule-buy", 1, "both-buy", "2026-12-29T16:00:00Z")]), ["A"]);
});

it("updates the drop, the week's move and the trend from a live price", () => {
  const r = withQuote(row("A", { return5d: 1 }), { price: 84, dayChangePct: 5 });
  assert.equal(r.drawdownPct, 16);
  assert.ok(Math.abs(r.return5d! - 6.05) < 1e-9);
  assert.equal(r.trend, "buy");
  assert.equal(withQuote(row("A"), { price: 49, dayChangePct: -8 }).low52w, 49);
});

it("escapes text, carries the disclaimer and splits long lists under Telegram's limit", () => {
  const many = Array.from({ length: 40 }, (_, i) => row(`T${i}`, { newsReason: "<b>AT&T</b> ".repeat(8) }));
  const msgs = alertMessages(many, "https://sundeas.com", "Dip finder");
  assert.ok(msgs.length > 1 && msgs.every((m) => m.length <= 4096));
  assert.ok(msgs[0].includes("&lt;b&gt;AT&amp;T"));
  assert.ok(msgs.at(-1)!.includes("This is not financial advice."));
});
