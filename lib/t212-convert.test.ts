import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { positionCurrency, toGbp } from "./t212-convert";

const rates = { GBP: 1, GBX: 0.01, USD: 0.75 };

describe("Trading 212 currency handling", () => {
  it("uses the instrument list, then the US suffix, and never guesses pounds vs pence", () => {
    assert.equal(positionCurrency("LLOYl_EQ", { LLOYl_EQ: "GBX" }), "GBX");
    assert.equal(positionCurrency("ANT_US_EQ", {}), "USD");
    assert.equal(positionCurrency("LLOYl_EQ", {}), null);
  });
  it("converts dollars and pence to pounds and keeps the % gain unchanged", () => {
    const usd = toGbp({ averagePrice: 100, currentPrice: 120 }, "USD", rates)!;
    assert.deepEqual(usd, { avg: 75, current: 90 });
    assert.equal(usd.current / usd.avg, 1.2);
    assert.deepEqual(toGbp({ averagePrice: 50, currentPrice: 60 }, "GBX", rates), { avg: 0.5, current: 0.6 });
  });
  it("returns null when there's no exchange rate", () => {
    assert.equal(toGbp({ averagePrice: 1, currentPrice: 1 }, "SEK", rates), null);
  });
});
