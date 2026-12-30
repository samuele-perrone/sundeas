import assert from "node:assert/strict";
import { it } from "node:test";
import { dipCheck, type DipInputs } from "./dip";

// Real numbers from 30 Dec 2026.
const MSFT: DipInputs = { price: 462.17, high: 559.15, trend: { high: 555, avg200: 450 }, revenueGrowthYoY: 17.9, analysts: { buy: 62, hold: 2, sell: 0 }, insiderMspr3m: null, newsTone: "mixed", earningsInDays: 27, isFund: false };

it("BUY for a big dip above its 200-day average, whatever the news says", () => {
  assert.equal(dipCheck(MSFT).verdict, "buy");
  const bad = dipCheck({ ...MSFT, newsTone: "negative", revenueGrowthYoY: -3 });
  assert.equal(bad.verdict, "buy");
  assert.deepEqual(bad.redFlags, ["Recent news is mostly negative.", "Sales are shrinking."]);
});

it("WAIT when the long-term trend is down or unknown, even with good news", () => {
  const down = dipCheck({ ...MSFT, trend: { high: 555, avg200: 500 }, newsTone: "positive" });
  assert.equal(down.verdict, "wait");
  assert.equal(down.rule[1].status, "fail");
  assert.equal(dipCheck({ ...MSFT, trend: null }).verdict, "wait");
});

it("a small pullback isn't a dip, and funds get no label", () => {
  assert.equal(dipCheck({ ...MSFT, price: 540 }).verdict, "not-a-dip");
  const fund = dipCheck({ ...MSFT, isFund: true });
  assert.equal(fund.verdict, "fund");
  assert.ok(!fund.background.some((c) => c.id === "growing"));
});

it("flags results within a week", () => {
  assert.match(dipCheck({ ...MSFT, earningsInDays: 1 }).redFlags[0], /Quarterly results in 1 day:/);
  assert.equal(dipCheck(MSFT).redFlags.length, 0);
});
