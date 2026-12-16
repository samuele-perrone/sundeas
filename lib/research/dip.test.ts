import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dipCheck, type DipInputs } from "./dip";

// Real numbers from 16 Dec 2026 (Finnhub), the three TrendSpider examples.
const base = { highLabel: "52-week high", chartTurnedUp: false, chartBrokeDown: false, isFund: false, earningsInDays: null, insiderMspr3m: null } as const;

const JPM: DipInputs = { ...base, price: 292.01, dayChangePct: 0.55, high: 366.5, low: 279.1, return5d: -5.6, revenueGrowthYoY: 109, analysts: { buy: 15, hold: 8, sell: 1 }, newsTone: "mixed" };
const CRWV: DipInputs = { ...base, price: 47.16, dayChangePct: 14.4, high: 138.3, low: 37.4, return5d: -11.9, revenueGrowthYoY: 129.6, analysts: { buy: 18, hold: 9, sell: 1 }, newsTone: "positive" };
const MSTR: DipInputs = { ...base, price: 53.63, dayChangePct: -5.5, high: 197, low: 60.1, return5d: -7.5, revenueGrowthYoY: 4.2, analysts: { buy: 10, hold: 2, sell: 1 }, newsTone: "negative" };

describe("dipCheck", () => {
  it("JPM: down 20% but still sliding and news is mixed -> wait for confirmation", () => {
    const r = dipCheck(JPM);
    assert.equal(r.verdict, "wait");
    assert.equal(Math.round(r.drawdownPct), 20);
    assert.match(r.explanation, /stopped falling/);
    assert.match(r.title, /Wait/);
  });

  it("CRWV: down 66%, bouncing 14% today, good news, revenue tripling -> confirmed", () => {
    const r = dipCheck(CRWV);
    assert.equal(r.verdict, "confirmed");
    assert.equal(r.checks.find((c) => c.id === "growing")!.status, "pass");
  });

  it("MSTR: below its old 52-week low with bad news -> falling knife", () => {
    const r = dipCheck(MSTR);
    assert.equal(r.verdict, "avoid");
    assert.ok(r.redFlags.some((f) => /new lows/.test(f)));
    assert.equal(r.checks.find((c) => c.id === "stopped")!.status, "fail");
  });

  it("a small pullback isn't a dip", () => {
    assert.equal(dipCheck({ ...CRWV, price: 130 }).verdict, "not-a-dip");
  });

  it("never 'confirmed' before the news has been checked", () => {
    assert.notEqual(dipCheck({ ...CRWV, newsTone: null }).verdict, "confirmed");
  });

  it("flags earnings within a week", () => {
    const r = dipCheck({ ...CRWV, earningsInDays: 1 });
    assert.ok(r.redFlags.some((f) => /Quarterly results in 1 day/.test(f)));
  });

  it("good news can't rescue a chart breakdown into 'confirmed'", () => {
    assert.notEqual(dipCheck({ ...CRWV, chartBrokeDown: true }).verdict, "confirmed");
  });

  it("funds skip the business-growth question", () => {
    const r = dipCheck({ ...CRWV, isFund: true, revenueGrowthYoY: null, analysts: null, highLabel: "100-day high" });
    assert.ok(!r.checks.some((c) => c.id === "growing"));
    assert.equal(r.verdict, "confirmed");
  });
});
