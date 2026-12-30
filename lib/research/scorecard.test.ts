import assert from "node:assert/strict";
import { it } from "node:test";
import type { Day } from "@/lib/market-stats";
import { changeBetween, score, scorecardMessage } from "./scorecard";

const line = (from: string, days: number, start: number, end: number): Day[] =>
  Array.from({ length: days + 1 }, (_, i) => ({ date: new Date(Date.parse(from) + i * 864e5).toISOString().slice(0, 10), close: start + ((end - start) * i) / days }));

it("measures from the first close after the signal to the last one in the period", () => {
  const d = line("2027-01-04", 10, 100, 110);
  assert.ok(Math.abs(changeBetween(d, "2027-01-02", "2027-01-09")! - 5) < 1e-9);
  assert.equal(changeBetween(d, "2027-01-14", "2027-01-20"), null);
});

it("stops at 3 months and converts dollars to pounds", () => {
  const signals = [{ ticker: "A", name: "A", signaled_on: "2027-01-01" }, { ticker: "B", name: "B", signaled_on: "2027-06-30" }, { ticker: "C", name: "C", signaled_on: "2027-07-10" }];
  const prices = { A: [...line("2027-01-01", 91, 100, 120), ...line("2027-04-03", 98, 10, 10)], B: line("2027-06-30", 10, 100, 90), C: [] };
  const { results, waiting } = score(signals, prices, line("2027-01-01", 190, 100, 100), [...line("2027-01-01", 91, 1, 1.2), ...line("2027-04-03", 98, 1.2, 1.2)], "2027-07-10");
  assert.equal(waiting, 1);
  assert.ok(results[0].done && Math.abs(results[0].share) < 1e-9); // +20% in dollars, but the pound rose 20%
  assert.ok(!results[1].done && Math.abs(results[1].share + 10) < 1e-9);
  const text = scorecardMessage({ results: [{ ...results[0], share: 5, fund: 2 }, results[1]], waiting });
  assert.match(text, /Finished \(3 months\)<\/b>\nBeating VWRP: <b>1 of 1/);
  assert.match(text, /Still running<\/b>\nBeating VWRP: <b>0 of 1/);
  assert.match(text, /Too early to judge: 1 finished/);
  assert.match(scorecardMessage({ results: [], waiting: 0 }), /No BUY labels recorded yet/);
});
