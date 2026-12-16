import { crossAt, macd, rsi, sma, type Candle } from "./indicators";

/**
 * Event study: for each rule, find every day it fired (using only data up to that day), then
 * measure the price change 5/10/20 trading days later. Compared against the average change
 * over any 5/10/20 days (the "baseline"), so a rule only looks good if it beat doing nothing.
 */

export const HORIZONS = [5, 10, 20] as const;

export interface RuleResult {
  id: string;
  label: string;
  direction: "bullish" | "bearish";
  signals: number; // times it fired with at least the shortest horizon of data after it
  lastFired: string | null;
  byHorizon: Record<number, { n: number; avgReturn: number | null; hitRate: number | null }>;
}

export interface Backtest {
  bars: number;
  from: string;
  to: string;
  baseline: Record<number, number | null>; // avg % change over any N days
  rules: RuleResult[];
}

type Rule = { id: string; label: string; direction: "bullish" | "bearish"; fires: (i: number) => boolean };

export function backtest(c: Candle[]): Backtest {
  const closes = c.map((x) => x.close);
  const m = macd(closes);
  const r = rsi(closes);
  const s20 = sma(closes, 20);
  const s50 = sma(closes, 50);
  const high20 = (i: number) => (i >= 20 ? Math.max(...c.slice(i - 20, i).map((x) => x.high)) : Infinity);
  const low20 = (i: number) => (i >= 20 ? Math.min(...c.slice(i - 20, i).map((x) => x.low)) : -Infinity);

  const rules: Rule[] = [
    { id: "macd-up", label: "MACD turns up", direction: "bullish", fires: (i) => crossAt(m.line, m.signal, i) === 1 },
    { id: "macd-down", label: "MACD turns down", direction: "bearish", fires: (i) => crossAt(m.line, m.signal, i) === -1 },
    { id: "20d-high", label: "New 20-day high", direction: "bullish", fires: (i) => closes[i] > high20(i) && !(closes[i - 1] > high20(i - 1)) },
    { id: "20d-low", label: "New 20-day low", direction: "bearish", fires: (i) => closes[i] < low20(i) && !(closes[i - 1] < low20(i - 1)) },
    { id: "rsi-low", label: "RSI drops below 30", direction: "bullish", fires: (i) => r[i] != null && r[i - 1] != null && r[i]! < 30 && r[i - 1]! >= 30 },
    { id: "rsi-high", label: "RSI rises above 70", direction: "bearish", fires: (i) => r[i] != null && r[i - 1] != null && r[i]! > 70 && r[i - 1]! <= 70 },
    { id: "ma-up", label: "20-day avg crosses above 50-day", direction: "bullish", fires: (i) => crossAt(s20, s50, i) === 1 },
    { id: "ma-down", label: "20-day avg crosses below 50-day", direction: "bearish", fires: (i) => crossAt(s20, s50, i) === -1 },
  ];

  const fwd = (i: number, h: number) => (i + h < c.length ? ((closes[i + h] - closes[i]) / closes[i]) * 100 : null);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

  const baseline: Record<number, number | null> = {};
  for (const h of HORIZONS) baseline[h] = avg(closes.map((_, i) => fwd(i, h)).filter((x): x is number => x !== null));

  const results: RuleResult[] = rules.map((rule) => {
    const fired: number[] = [];
    for (let i = 1; i < c.length; i++) if (rule.fires(i)) fired.push(i);
    const byHorizon: RuleResult["byHorizon"] = {};
    for (const h of HORIZONS) {
      const rets = fired.map((i) => fwd(i, h)).filter((x): x is number => x !== null);
      // "Hit" = moved the way the rule implies.
      const hits = rets.filter((x) => (rule.direction === "bullish" ? x > 0 : x < 0)).length;
      byHorizon[h] = { n: rets.length, avgReturn: avg(rets), hitRate: rets.length ? (hits / rets.length) * 100 : null };
    }
    return {
      id: rule.id,
      label: rule.label,
      direction: rule.direction,
      signals: fired.filter((i) => i + HORIZONS[0] < c.length).length,
      lastFired: fired.length ? c[fired[fired.length - 1]].time : null,
      byHorizon,
    };
  });

  return { bars: c.length, from: c[0]?.time ?? "", to: c[c.length - 1]?.time ?? "", baseline, rules: results };
}
