import { crossAt, macd, rsi, sma, type Candle, type Series } from "./indicators";

/**
 * Rule-based chart reading, TrendSpider-style but transparent: every finding says what was
 * measured, why it matters and what would prove it wrong. Educational, never a forecast.
 */

export type Direction = "bullish" | "bearish" | "neutral";

export interface Pivot {
  index: number;
  price: number;
  type: "high" | "low";
}

export interface Trendline {
  kind: "resistance" | "support"; // falling line over highs / rising line under lows
  from: { index: number; price: number };
  to: { index: number; price: number }; // projected to the last bar
  valueNow: number;
  broken: boolean; // last close is on the wrong side of the line
  brokenRecently: boolean; // ...and it crossed in the last 5 bars
}

export interface Level {
  price: number;
  touches: number;
  kind: "support" | "resistance"; // relative to the last close
}

export interface VolumeBin {
  low: number;
  high: number;
  volume: number;
}

export interface Finding {
  id: string;
  label: string;
  direction: Direction;
  detail: string; // what was measured, plain English
  invalidation?: string; // what would prove it wrong
  /** Bars the finding spans, for drawing (inclusive). */
  from?: number;
  to?: number;
}

export interface Analysis {
  lastClose: number;
  lastTime: string;
  pivots: Pivot[];
  trendlines: Trendline[];
  levels: Level[];
  volumeProfile: VolumeBin[];
  thinZoneAbove: { low: number; high: number } | null;
  findings: Finding[];
  bias: Direction;
  indicators: { sma20: Series; sma50: Series; rsi14: Series; macd: ReturnType<typeof macd> };
}

const pct = (a: number, b: number) => ((a - b) / b) * 100;
const fmt = (n: number) => (n >= 100 ? n.toFixed(0) : n.toFixed(2));

/** Swing highs/lows: a bar that is the extreme of the `k` bars either side. */
export function findPivots(c: Candle[], k = 4): Pivot[] {
  const out: Pivot[] = [];
  for (let i = k; i < c.length - k; i++) {
    const win = c.slice(i - k, i + k + 1);
    if (c[i].high === Math.max(...win.map((x) => x.high))) out.push({ index: i, price: c[i].high, type: "high" });
    if (c[i].low === Math.min(...win.map((x) => x.low))) out.push({ index: i, price: c[i].low, type: "low" });
  }
  return out;
}

/**
 * The most significant falling line across swing highs (or rising line under swing lows) that
 * no close between its anchors violated by more than 1%. Longest valid span wins.
 */
export function findTrendline(c: Candle[], pivots: Pivot[], kind: "resistance" | "support"): Trendline | null {
  const pts = pivots.filter((p) => p.type === (kind === "resistance" ? "high" : "low"));
  let best: Trendline | null = null;
  let bestSpan = 0;
  const last = c.length - 1;
  for (let a = 0; a < pts.length; a++) {
    for (let b = a + 1; b < pts.length; b++) {
      const A = pts[a];
      const B = pts[b];
      const slope = (B.price - A.price) / (B.index - A.index);
      if (kind === "resistance" ? slope >= 0 : slope <= 0) continue;
      const at = (i: number) => A.price + slope * (i - A.index);
      let valid = true;
      for (let i = A.index + 1; i < B.index && valid; i++) {
        if (kind === "resistance" ? c[i].close > at(i) * 1.01 : c[i].close < at(i) * 0.99) valid = false;
      }
      if (!valid || at(last) <= 0) continue;
      const span = B.index - A.index;
      if (span <= bestSpan) continue;
      const broken = kind === "resistance" ? c[last].close > at(last) : c[last].close < at(last);
      let crossedAt = -1;
      for (let i = Math.max(B.index + 1, last - 4); i <= last; i++) {
        const above = c[i].close > at(i);
        const prevAbove = c[i - 1].close > at(i - 1);
        if (above !== prevAbove) crossedAt = i;
      }
      bestSpan = span;
      best = {
        kind,
        from: { index: A.index, price: A.price },
        to: { index: last, price: at(last) },
        valueNow: at(last),
        broken,
        brokenRecently: broken && crossedAt >= 0,
      };
    }
  }
  return best;
}

/** Price levels where swing points cluster (within 2%), touched at least twice. */
export function findLevels(pivots: Pivot[], lastClose: number): Level[] {
  const sorted = [...pivots].sort((a, b) => a.price - b.price);
  const clusters: Pivot[][] = [];
  for (const p of sorted) {
    const cl = clusters[clusters.length - 1];
    if (cl && Math.abs(pct(p.price, cl[0].price)) <= 2) cl.push(p);
    else clusters.push([p]);
  }
  return clusters
    .filter((cl) => cl.length >= 2)
    .map((cl) => {
      const price = cl.reduce((s, p) => s + p.price, 0) / cl.length;
      return { price, touches: cl.length, kind: price <= lastClose ? ("support" as const) : ("resistance" as const) };
    });
}

/** Volume traded per price band (by close), and the first thin band above the last close. */
export function volumeProfile(c: Candle[], bins = 24) {
  const lo = Math.min(...c.map((x) => x.low));
  const hi = Math.max(...c.map((x) => x.high));
  const step = (hi - lo) / bins || 1;
  const profile: VolumeBin[] = Array.from({ length: bins }, (_, i) => ({ low: lo + i * step, high: lo + (i + 1) * step, volume: 0 }));
  for (const x of c) profile[Math.min(bins - 1, Math.floor((x.close - lo) / step))].volume += x.volume;
  const vols = profile.map((b) => b.volume).sort((a, b) => a - b);
  const median = vols[Math.floor(vols.length / 2)];
  const last = c[c.length - 1].close;
  let thin: { low: number; high: number } | null = null;
  for (const b of profile) {
    if (b.high <= last) continue;
    if (b.volume < median * 0.5) {
      thin = thin ? { low: thin.low, high: b.high } : { low: Math.max(b.low, last), high: b.high };
    } else if (thin) break;
  }
  return { profile, thinZoneAbove: thin };
}

/** Inverse head & shoulders (bullish) or head & shoulders (bearish) from the last three swings. */
export function findHeadAndShoulders(c: Candle[], pivots: Pivot[], inverse: boolean): Finding | null {
  const type = inverse ? "low" : "high";
  const swings = pivots.filter((p) => p.type === type).slice(-3);
  if (swings.length < 3) return null;
  const [L, H, R] = swings;
  const headIsExtreme = inverse ? H.price < L.price && H.price < R.price : H.price > L.price && H.price > R.price;
  const shouldersMatch = Math.abs(pct(L.price, R.price)) <= 8;
  const headDepth = inverse ? pct(Math.min(L.price, R.price), H.price) : pct(H.price, Math.max(L.price, R.price));
  if (!headIsExtreme || !shouldersMatch || headDepth < 3) return null;
  const between = c.slice(L.index, R.index + 1);
  const neckline = inverse ? Math.max(...between.map((x) => x.high)) : Math.min(...between.map((x) => x.low));
  const last = c[c.length - 1].close;
  const confirmed = inverse ? last > neckline : last < neckline;
  const name = inverse ? "Inverse head & shoulders" : "Head & shoulders";
  return {
    id: inverse ? "inverse-hs" : "hs",
    label: `${name}${confirmed ? " (confirmed)" : " (forming)"}`,
    direction: inverse ? "bullish" : "bearish",
    detail: inverse
      ? `Three lows: ${fmt(L.price)}, a deeper ${fmt(H.price)}, then ${fmt(R.price)}. Chart traders read this as a possible bottom. ${confirmed ? `Price has closed above the "neckline" at ${fmt(neckline)}.` : `It only counts once price closes above the "neckline" at ${fmt(neckline)}.`}`
      : `Three highs: ${fmt(L.price)}, a higher ${fmt(H.price)}, then ${fmt(R.price)}. Chart traders read this as a possible top. ${confirmed ? `Price has closed below the "neckline" at ${fmt(neckline)}.` : `It only counts once price closes below the "neckline" at ${fmt(neckline)}.`}`,
    invalidation: inverse ? `A close below the right shoulder at ${fmt(R.price)}.` : `A close above the right shoulder at ${fmt(R.price)}.`,
    from: L.index,
    to: c.length - 1,
  };
}

/** Double bottom / double top from the last two swings of a kind. */
export function findDouble(c: Candle[], pivots: Pivot[], bottom: boolean): Finding | null {
  const swings = pivots.filter((p) => p.type === (bottom ? "low" : "high")).slice(-2);
  if (swings.length < 2) return null;
  const [A, B] = swings;
  if (Math.abs(pct(A.price, B.price)) > 3 || B.index - A.index < 8) return null;
  const between = c.slice(A.index, B.index + 1);
  const mid = bottom ? Math.max(...between.map((x) => x.high)) : Math.min(...between.map((x) => x.low));
  if (Math.abs(pct(mid, A.price)) < 5) return null;
  const last = c[c.length - 1].close;
  const confirmed = bottom ? last > mid : last < mid;
  return {
    id: bottom ? "double-bottom" : "double-top",
    label: `${bottom ? "Double bottom" : "Double top"}${confirmed ? " (confirmed)" : " (forming)"}`,
    direction: bottom ? "bullish" : "bearish",
    detail: `Two ${bottom ? "lows" : "highs"} at about the same price (${fmt(A.price)} and ${fmt(B.price)}) with a ${bottom ? "rally" : "dip"} to ${fmt(mid)} between them. ${confirmed ? `Price has closed ${bottom ? "above" : "below"} ${fmt(mid)}.` : `It only counts once price closes ${bottom ? "above" : "below"} ${fmt(mid)}.`}`,
    invalidation: `A close ${bottom ? "below" : "above"} ${fmt(Math.min(A.price, B.price))}.`,
    from: A.index,
    to: c.length - 1,
  };
}

/** Everything the page shows for one ticker. Needs ~40+ bars to say anything useful. */
export function analyze(c: Candle[]): Analysis {
  const closes = c.map((x) => x.close);
  const last = c.length - 1;
  const lastClose = closes[last];
  const pivots = findPivots(c);
  const sma20 = sma(closes, 20);
  const sma50 = sma(closes, 50);
  const rsi14 = rsi(closes);
  const m = macd(closes);
  // A line that broke long ago and is now far from the price says nothing about today: drop it.
  const STALE_PCT = 8;
  const trendlines = [findTrendline(c, pivots, "resistance"), findTrendline(c, pivots, "support")].filter(
    (t): t is Trendline => t !== null && !(t.broken && !t.brokenRecently && Math.abs(pct(t.valueNow, lastClose)) > STALE_PCT)
  );
  const levels = findLevels(pivots, lastClose);
  const { profile, thinZoneAbove } = volumeProfile(c);
  const findings: Finding[] = [];

  for (const t of trendlines) {
    if (t.kind === "resistance" && t.broken) {
      findings.push({
        id: "downtrend-break",
        label: t.brokenRecently ? "Breakout above the downtrend line" : "Trading above the old downtrend line",
        direction: "bullish",
        detail: `The falling line across recent highs is at ${fmt(t.valueNow)} today and price closed above it at ${fmt(lastClose)}.`,
        invalidation: `A close back below ${fmt(t.valueNow)}, the line, would mean the breakout failed.`,
        from: t.from.index,
        to: last,
      });
    } else if (t.kind === "resistance") {
      findings.push({
        id: "downtrend",
        label: "Still under a downtrend line",
        direction: "bearish",
        detail: `A falling line across recent highs sits at ${fmt(t.valueNow)}, ${Math.abs(pct(t.valueNow, lastClose)).toFixed(1)}% above the last close.`,
        invalidation: `A close above ${fmt(t.valueNow)}.`,
        from: t.from.index,
        to: last,
      });
    } else if (t.kind === "support" && t.broken) {
      findings.push({
        id: "uptrend-break",
        label: t.brokenRecently ? "Broke below the uptrend line" : "Trading below the old uptrend line",
        direction: "bearish",
        detail: `The rising line under recent lows is at ${fmt(t.valueNow)} and price closed below it at ${fmt(lastClose)}.`,
        invalidation: `A close back above ${fmt(t.valueNow)}.`,
        from: t.from.index,
        to: last,
      });
    } else {
      findings.push({
        id: "uptrend",
        label: "Holding an uptrend line",
        direction: "bullish",
        detail: `A rising line under recent lows sits at ${fmt(t.valueNow)}, ${Math.abs(pct(lastClose, t.valueNow)).toFixed(1)}% below the last close.`,
        invalidation: `A close below ${fmt(t.valueNow)}.`,
        from: t.from.index,
        to: last,
      });
    }
  }

  for (const f of [findHeadAndShoulders(c, pivots, true), findHeadAndShoulders(c, pivots, false)]) {
    if (f) findings.push(f);
  }
  const dBottom = findDouble(c, pivots, true);
  const dTop = findDouble(c, pivots, false);
  const forming = (f: Finding | null) => !!f && f.label.endsWith("(forming)");
  if (forming(dBottom) && forming(dTop)) {
    // Two matching lows and two matching highs, neither broken: the price is boxed in, not reversing.
    const lows = pivots.filter((p) => p.type === "low").slice(-2).map((p) => p.price);
    const highs = pivots.filter((p) => p.type === "high").slice(-2).map((p) => p.price);
    const floor = Math.min(...lows);
    const ceiling = Math.max(...highs);
    findings.push({
      id: "range",
      label: "Stuck in a range",
      direction: "neutral",
      detail: `Price keeps bouncing between about ${fmt(floor)} and ${fmt(ceiling)}. Chart traders wait for a close outside the range before reading a direction.`,
      invalidation: `A close above ${fmt(ceiling)} (bullish) or below ${fmt(floor)} (bearish) ends the range.`,
      from: Math.min(dBottom!.from!, dTop!.from!),
      to: last,
    });
  } else {
    for (const f of [dBottom, dTop]) if (f) findings.push(f);
  }

  // 20-day breakout / breakdown on the last bar
  if (last >= 20) {
    const prev = c.slice(last - 20, last);
    const hi = Math.max(...prev.map((x) => x.high));
    const lo = Math.min(...prev.map((x) => x.low));
    if (lastClose > hi)
      findings.push({ id: "20d-high", label: "New 20-day high", direction: "bullish", detail: `Closed at ${fmt(lastClose)}, above the previous 20-day high of ${fmt(hi)}.`, invalidation: `Slipping back under ${fmt(hi)}.` });
    if (lastClose < lo)
      findings.push({ id: "20d-low", label: "New 20-day low", direction: "bearish", detail: `Closed at ${fmt(lastClose)}, below the previous 20-day low of ${fmt(lo)}.`, invalidation: `Recovering above ${fmt(lo)}.` });
  }

  // MACD cross in the last 5 bars
  for (let i = last; i > last - 5 && i > 0; i--) {
    const x = crossAt(m.line, m.signal, i);
    if (x !== 0) {
      findings.push({
        id: x > 0 ? "macd-up" : "macd-down",
        label: x > 0 ? "MACD turned up" : "MACD turned down",
        direction: x > 0 ? "bullish" : "bearish",
        detail: `The MACD line crossed ${x > 0 ? "above" : "below"} its signal line ${last - i === 0 ? "today" : `${last - i} day${last - i > 1 ? "s" : ""} ago`}, a sign momentum is shifting ${x > 0 ? "up" : "down"}.`,
        invalidation: `MACD crossing back ${x > 0 ? "below" : "above"} the signal line.`,
      });
      break;
    }
  }

  // Moving-average cross (20 vs 50; 200-day needs more history than the free data has)
  for (let i = last; i > last - 5 && i > 0; i--) {
    const x = crossAt(sma20, sma50, i);
    if (x !== 0) {
      findings.push({
        id: x > 0 ? "ma-up" : "ma-down",
        label: x > 0 ? "20-day average crossed above 50-day" : "20-day average crossed below 50-day",
        direction: x > 0 ? "bullish" : "bearish",
        detail: `The short-term average moved ${x > 0 ? "above" : "below"} the medium-term one, which trend followers read as the trend turning ${x > 0 ? "up" : "down"}.`,
      });
      break;
    }
  }

  const r = rsi14[last];
  if (r != null && r >= 70)
    findings.push({ id: "rsi-high", label: `RSI ${r.toFixed(0)}: overbought`, direction: "bearish", detail: "RSI above 70 means the price has risen fast; it often pauses or pulls back, though strong trends can stay overbought for weeks." });
  if (r != null && r <= 30)
    findings.push({ id: "rsi-low", label: `RSI ${r.toFixed(0)}: oversold`, direction: "bullish", detail: "RSI below 30 means the price has fallen fast; bounces are common, though weak trends can stay oversold." });

  if (thinZoneAbove)
    findings.push({
      id: "thin-zone",
      label: "Thin trading zone above",
      direction: "neutral",
      detail: `Little volume has traded between ${fmt(thinZoneAbove.low)} and ${fmt(thinZoneAbove.high)} (the "volume gap"). Traders expect prices to move through such zones quickly, in either direction, because few past buyers or sellers sit there.`,
    });

  const score = findings.reduce((s, f) => s + (f.direction === "bullish" ? 1 : f.direction === "bearish" ? -1 : 0), 0);
  return {
    lastClose,
    lastTime: c[last].time,
    pivots,
    trendlines,
    levels,
    volumeProfile: profile,
    thinZoneAbove,
    findings,
    bias: score > 0 ? "bullish" : score < 0 ? "bearish" : "neutral",
    indicators: { sma20, sma50, rsi14, macd: m },
  };
}
