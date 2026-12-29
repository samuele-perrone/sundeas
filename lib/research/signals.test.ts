import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { combine, trendSignal } from "./signals";

// Real numbers from the 16 Dec 2026 scan.
describe("trendSignal", () => {
  it("MU: up 11% this week -> buy", () => {
    const t = trendSignal({ price: 794, low: 400, dayChangePct: 7.9, return5d: 11.2 });
    assert.equal(t.signal, "buy");
    assert.match(t.reason, /up 11.2% this week/);
  });
  it("MSTR: below its old low, falling -> sell", () => {
    assert.equal(trendSignal({ price: 53.6, low: 60.1, dayChangePct: -5.5, return5d: -7.5 }).signal, "sell");
  });
  it("CRM: down 10% this week -> sell", () => {
    assert.match(trendSignal({ price: 200, low: 150, dayChangePct: -2.7, return5d: -10.3 }).reason, /Falling: down 10.3%/);
  });
  it("CRWV: +14% today but -12% this week -> still sell (one day is not a turn)", () => {
    assert.equal(trendSignal({ price: 47.2, low: 37.4, dayChangePct: 14.4, return5d: -11.9 }).signal, "sell");
  });
  it("INTC: +4.5% today, small dip this week -> buy", () => {
    assert.equal(trendSignal({ price: 30, low: 20, dayChangePct: 4.5, return5d: -2.5 }).signal, "buy");
  });
  it("GOOGL 29 Dec: up 2.1% this week but falling today -> not a recovery", () => {
    const t = trendSignal({ price: 285.67, low: 150, dayChangePct: -1.5, return5d: 2.08 });
    assert.equal(t.signal, "neutral");
    assert.match(t.reason, /but down 1.5%/);
  });
  it("flat week -> neutral", () => {
    assert.equal(trendSignal({ price: 100, low: 80, dayChangePct: 0.3, return5d: 0.4 }).signal, "neutral");
  });
});

describe("combine", () => {
  it("both buy / both sell / mixed / not read yet", () => {
    assert.equal(combine("buy", "buy").overall, "both-buy");
    assert.equal(combine("sell", "sell").overall, "both-sell");
    assert.equal(combine("buy", "sell").overall, "mixed");
    assert.equal(combine("neutral", "buy").overall, "mixed");
    assert.match(combine("neutral", "neutral").label, /No clear signal/);
    assert.equal(combine(null, "buy").overall, "pending");
  });
});
