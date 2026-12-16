/** Daily OHLCV bar. `time` is "YYYY-MM-DD"; arrays are always oldest first. */
export interface Candle {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Series = (number | null)[];

/** Simple moving average; null until `n` values are available. */
export function sma(values: number[], n: number): Series {
  const out: Series = [];
  let sum = 0;
  values.forEach((v, i) => {
    sum += v;
    if (i >= n) sum -= values[i - n];
    out.push(i >= n - 1 ? sum / n : null);
  });
  return out;
}

/** Exponential moving average seeded with the SMA of the first `n` values. */
export function ema(values: number[], n: number): Series {
  const out: Series = [];
  const k = 2 / (n + 1);
  let prev: number | null = null;
  values.forEach((v, i) => {
    if (i < n - 1) return out.push(null);
    if (prev === null) prev = values.slice(0, n).reduce((a, b) => a + b, 0) / n;
    else prev = v * k + prev * (1 - k);
    out.push(prev);
  });
  return out;
}

/** Wilder's RSI (default 14). */
export function rsi(closes: number[], n = 14): Series {
  const out: Series = closes.map(() => null);
  if (closes.length <= n) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = closes[i] - closes[i - 1];
    gain += Math.max(d, 0);
    loss += Math.max(-d, 0);
  }
  gain /= n;
  loss /= n;
  out[n] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = n + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (n - 1) + Math.max(d, 0)) / n;
    loss = (loss * (n - 1) + Math.max(-d, 0)) / n;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

/** MACD (12, 26, 9): line = EMA12 − EMA26, signal = EMA9 of the line, histogram = line − signal. */
export function macd(closes: number[], fast = 12, slow = 26, signalN = 9) {
  const f = ema(closes, fast);
  const s = ema(closes, slow);
  const line: Series = closes.map((_, i) => (f[i] !== null && s[i] !== null ? f[i]! - s[i]! : null));
  const firstLine = line.findIndex((v) => v !== null);
  const signal: Series = closes.map(() => null);
  if (firstLine >= 0) {
    const sig = ema(line.slice(firstLine) as number[], signalN);
    sig.forEach((v, j) => (signal[firstLine + j] = v));
  }
  const histogram: Series = line.map((v, i) => (v !== null && signal[i] !== null ? v - signal[i]! : null));
  return { line, signal, histogram };
}

/** Index where `a` crossed above (`1`) or below (`-1`) `b` between i-1 and i, else 0. */
export function crossAt(a: Series, b: Series, i: number): -1 | 0 | 1 {
  if (i < 1 || a[i] == null || b[i] == null || a[i - 1] == null || b[i - 1] == null) return 0;
  if (a[i - 1]! <= b[i - 1]! && a[i]! > b[i]!) return 1;
  if (a[i - 1]! >= b[i - 1]! && a[i]! < b[i]!) return -1;
  return 0;
}
