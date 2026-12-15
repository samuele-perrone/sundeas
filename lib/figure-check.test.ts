import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dropSentencesWith, findUnsourcedFigures, unsourcedIn } from "./figure-check";

const SOURCE = `VWRPl: 88.5% of portfolio, P&L -3.3%. Price trend: -2.4% over 7 days, -3.0% over 30 days.
  - [Apple ≈4.1% of fund] "Apple shares slip" (Yahoo)
  - "Nvidia trades below $120 as 86% of traders see a bubble" (Reuters)
ANT: 11.5% of portfolio, P&L +8.1%. FTSE 250, S&P 500, 15-year deal.`;

describe("findUnsourcedFigures", () => {
  it("accepts figures that are in the data, including rounding and sign", () => {
    const out =
      "VWRP is 88.5% of the portfolio and fell 2.4% this week (3.0% over 30 days). Apple is ≈4% of the fund; 86% of traders see a bubble; Nvidia is under $120.";
    assert.deepEqual(findUnsourcedFigures(out, SOURCE), []);
  });

  it("flags made-up percentages, fees and ranges (real examples from earlier briefings)", () => {
    assert.deepEqual(findUnsourcedFigures("an ongoing charge under 0.25%", SOURCE), ["0.25%"]);
    assert.deepEqual(findUnsourcedFigures("its ~11% non-developed allocation", SOURCE), ["11%"]);
    assert.deepEqual(findUnsourcedFigures("would reduce drawdowns by 20–30%", SOURCE), ["20–30%"]);
    assert.deepEqual(findUnsourcedFigures("a yield of 4.25 per cent", SOURCE), ["4.25 per cent"]);
    assert.deepEqual(findUnsourcedFigures("a £750 minimum", SOURCE), ["£750"]);
  });

  it("ignores plain whole numbers: counts, index names, dates", () => {
    assert.deepEqual(findUnsourcedFigures("3 funds, the FTSE 100, the S&P 500, in 2027, a 10-year view", SOURCE), []);
  });

  it("collects across fields without duplicates", () => {
    assert.deepEqual(unsourcedIn(["fees of 0.25%", "again 0.25%", "fine 88.5%"], SOURCE), ["0.25%"]);
  });
});

describe("dropSentencesWith", () => {
  it("removes only the sentences containing the figures", () => {
    const text = "VWRP fell 2.4% this week. Its fee is under 0.25%. Bonds could add ballast.";
    assert.equal(dropSentencesWith(text, ["0.25%"]), "VWRP fell 2.4% this week. Bonds could add ballast.");
  });

  it("keeps the text when every sentence would go (never blanks a field)", () => {
    assert.equal(dropSentencesWith("Fees are 0.25%.", ["0.25%"]), "Fees are 0.25%.");
  });

  it("is a no-op with nothing to drop", () => {
    assert.equal(dropSentencesWith("Unchanged.", []), "Unchanged.");
  });
});
