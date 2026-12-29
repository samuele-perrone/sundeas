import assert from "node:assert/strict";
import { it } from "node:test";
import { describe as stats, type Day } from "./market-stats";

const series = (closes: number[]): Day[] => closes.map((close, i) => ({ date: new Date(Date.UTC(2021, 0, 1) + i * 864e5 * 1.45).toISOString().slice(0, 10), close }));

it("describes changes, distance from the high and the biggest fall", () => {
  const c = [...Array.from({ length: 300 }, (_, i) => 100 + i / 3), ...Array.from({ length: 21 }, () => 150)];
  const text = stats(series(c)).join("\n");
  assert.match(text, /1 week \+0\.0%/);
  assert.match(text, /Now 24\.9% below its 1-year high/); // peak 199.67 -> 150
  assert.match(text, /Biggest fall from a peak in this period: -24\.9%/);
});

it("says a steadily rising price was always higher a year later, and copes with short history", () => {
  const up = stats(series(Array.from({ length: 800 }, (_, i) => 100 * 1.0005 ** i))).join("\n");
  assert.match(up, /ended higher 100% of the time/);
  assert.deepEqual(stats(series([1, 2])), ["Not enough price history for statistics."]);
});
