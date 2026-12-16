import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyze, findDouble, findHeadAndShoulders, findPivots, findTrendline, volumeProfile } from "./analysis";
import { backtest } from "./backtest";
import { crossAt, ema, macd, rsi, sma, type Candle } from "./indicators";

/** Build daily candles from a list of closes (high/low ±1%, flat volume unless given). */
function candles(closes: number[], volume?: (i: number) => number): Candle[] {
  return closes.map((c, i) => ({
    time: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
    open: c,
    high: c * 1.01,
    low: c * 0.99,
    close: c,
    volume: volume ? volume(i) : 1000,
  }));
}
/** Straight line from a to b over n steps (inclusive of a, exclusive of b). */
const line = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / n);

describe("indicators", () => {
  it("SMA and EMA", () => {
    assert.deepEqual(sma([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
    const e = ema([1, 2, 3, 4, 5], 3);
    assert.equal(e[2], 2);
    assert.equal(e[3], 3); // 4*0.5 + 2*0.5
  });

  it("RSI is 100 on a straight climb and 0 on a straight fall", () => {
    assert.equal(rsi(line(10, 30, 30))[29], 100);
    assert.equal(rsi(line(30, 10, 30))[29], 0);
  });

  it("MACD is positive in an uptrend and its histogram is line − signal", () => {
    const m = macd(line(10, 50, 80));
    assert.ok(m.line[79]! > 0);
    assert.ok(Math.abs(m.histogram[79]! - (m.line[79]! - m.signal[79]!)) < 1e-9);
  });

  it("crossAt detects both directions", () => {
    assert.equal(crossAt([1, 3], [2, 2], 1), 1);
    assert.equal(crossAt([3, 1], [2, 2], 1), -1);
    assert.equal(crossAt([3, 4], [2, 2], 1), 0);
  });
});

describe("chart reading", () => {
  // Down from 100 to a 60 low, back up: an inverse head & shoulders (70 / 60 / 71) under a falling trend.
  const ihs = [
    ...line(100, 70, 15), ...line(70, 82, 6), ...line(82, 60, 8), ...line(60, 85, 8),
    ...line(85, 71, 6), ...line(71, 90, 8), 90, 91,
  ];

  it("finds swing highs and lows", () => {
    const p = findPivots(candles(ihs));
    assert.ok(p.some((x) => x.type === "low" && Math.round(x.price) === 59)); // 60 low −1%
    assert.ok(p.some((x) => x.type === "high"));
  });

  it("spots the inverse head & shoulders and confirms it above the neckline", () => {
    const c = candles(ihs);
    const f = findHeadAndShoulders(c, findPivots(c), true);
    assert.ok(f, "pattern found");
    assert.equal(f!.direction, "bullish");
    assert.match(f!.label, /confirmed/);
  });

  it("doesn't call a head & shoulders in a steady uptrend", () => {
    const c = candles(line(50, 100, 80));
    assert.equal(findHeadAndShoulders(c, findPivots(c), true), null);
    assert.equal(findHeadAndShoulders(c, findPivots(c), false), null);
  });

  it("spots a double bottom", () => {
    const db = [...line(100, 70, 12), ...line(70, 85, 8), ...line(85, 71, 8), ...line(71, 88, 10), 89, 90];
    const c = candles(db);
    const f = findDouble(c, findPivots(c), true);
    assert.ok(f);
    assert.equal(f!.direction, "bullish");
  });

  it("draws a falling resistance line and sees the breakout", () => {
    // Lower highs (100, 90, 80) with dips between, then a jump above the line.
    const s = [...line(100, 70, 8), ...line(70, 90, 8), ...line(90, 65, 8), ...line(65, 80, 8), ...line(80, 60, 8), ...line(60, 95, 10)];
    const c = candles(s);
    const t = findTrendline(c, findPivots(c), "resistance");
    assert.ok(t, "line found");
    assert.ok(t!.from.price > t!.valueNow, "falling");
    assert.equal(t!.broken, true);
  });

  it("finds a thin volume zone above the price", () => {
    // Heavy volume at 50-60 and 80-90, almost none in between; price sits at 60.
    const s = [...line(80, 90, 20), ...line(90, 50, 6), ...line(50, 60, 20)];
    const c = candles(s, (i) => (i >= 20 && i < 26 ? 10 : 1000));
    const { thinZoneAbove } = volumeProfile(c);
    assert.ok(thinZoneAbove, "zone found");
    assert.ok(thinZoneAbove!.low >= 59 && thinZoneAbove!.high <= 82);
  });

  it("reports a range, not a double bottom and a double top at once", () => {
    // Highs ~100, lows ~80, twice each: boxed in.
    const box = [...line(90, 100, 6), ...line(100, 80, 10), ...line(80, 100, 10), ...line(100, 80, 10), ...line(80, 90, 6), 90, 90];
    const a = analyze(candles(box));
    assert.ok(a.findings.some((f) => f.id === "range"), "range found");
    assert.ok(!a.findings.some((f) => f.id === "double-bottom" || f.id === "double-top"));
  });

  it("drops a trendline that broke long ago and is now far from the price", () => {
    // Rising line under early lows, then a collapse far below it.
    const s = [...line(50, 70, 10), ...line(70, 60, 5), ...line(60, 80, 10), ...line(80, 70, 5), ...line(70, 90, 10), ...line(90, 40, 15), ...line(40, 42, 10)];
    const a = analyze(candles(s));
    assert.ok(!a.trendlines.some((t) => t.kind === "support" && Math.abs(t.valueNow - 42) / 42 > 0.08));
  });

  it("analyze() summarises a breakout as bullish with an invalidation for each pattern", () => {
    const a = analyze(candles(ihs));
    assert.equal(a.bias, "bullish");
    for (const f of a.findings.filter((x) => x.id === "inverse-hs" || x.id === "downtrend-break")) {
      assert.ok(f.invalidation, `${f.id} says what would prove it wrong`);
    }
  });
});

describe("backtest", () => {
  it("measures forward returns against the baseline, using only past data", () => {
    // Zig-zag uptrend so signals fire repeatedly.
    const s = Array.from({ length: 100 }, (_, i) => 50 + i * 0.5 + 6 * Math.sin(i / 4));
    const b = backtest(candles(s));
    assert.equal(b.bars, 100);
    assert.ok(b.baseline[5]! > 0, "uptrend baseline is positive");
    const up = b.rules.find((r) => r.id === "macd-up")!;
    assert.ok(up.signals > 0, "MACD turned up at least once");
    for (const h of [5, 10, 20]) {
      const x = up.byHorizon[h];
      if (x.n > 0) assert.ok(x.hitRate! >= 0 && x.hitRate! <= 100);
    }
  });

  it("never counts a signal without enough bars after it", () => {
    const b = backtest(candles(line(10, 20, 30)));
    for (const r of b.rules) assert.ok(r.byHorizon[20].n <= Math.max(0, 30 - 20));
  });
});
