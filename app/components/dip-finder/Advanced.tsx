import ChartView, { type ChartOverlay } from "@/app/components/charts/ChartView";
import type { Analysis, Direction } from "@/lib/technical/analysis";
import { backtest, HORIZONS } from "@/lib/technical/backtest";
import type { Candle } from "@/lib/technical/indicators";

const BIAS: Record<Direction, { label: string; className: string }> = {
  bullish: { label: "Leaning bullish", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300" },
  bearish: { label: "Leaning bearish", className: "bg-red-100 text-red-800 dark:bg-red-400/15 dark:text-red-300" },
  neutral: { label: "No clear lean", className: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300" },
};
const DOT: Record<Direction, string> = { bullish: "bg-emerald-500", bearish: "bg-red-500", neutral: "bg-amber-500" };
const signed = (n: number | null | undefined, digits = 1) =>
  n == null ? "—" : `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(digits)}%`;

/** The trader's view, closed by default: full chart, rule-based patterns, backtest. */
export default function Advanced({
  display,
  candles,
  analysis,
  alerts,
}: {
  display: string;
  candles: Candle[];
  analysis: Analysis;
  alerts: { level: number; direction: "above" | "below" }[];
}) {
  const bt = backtest(candles);
  const overlay: ChartOverlay = {
    sma20: analysis.indicators.sma20,
    sma50: analysis.indicators.sma50,
    macdLine: analysis.indicators.macd.line,
    macdSignal: analysis.indicators.macd.signal,
    macdHist: analysis.indicators.macd.histogram,
    trendlines: analysis.trendlines.map((tl) => ({
      kind: tl.kind,
      from: { time: candles[tl.from.index].time, price: tl.from.price },
      to: { time: candles[tl.to.index].time, price: tl.to.price },
    })),
    levels: [...analysis.levels].sort((a, b) => b.touches - a.touches).slice(0, 4),
    alerts,
  };
  return (
    <details className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <summary className="cursor-pointer py-1 text-base font-semibold text-[var(--foreground)]">
        Advanced (for traders): full chart, patterns and backtest
      </summary>
      <div className="mt-4">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${BIAS[analysis.bias].className}`}>{BIAS[analysis.bias].label}</span>
          <span className="text-xs text-[var(--muted)]">rule-based chart reading</span>
        </div>
        <ChartView candles={candles} overlay={overlay} />
        <p className="mt-2 text-xs text-[var(--muted)]">
          Lines: <span className="font-medium text-amber-600">20-day avg</span> ·{" "}
          <span className="font-medium text-violet-600">50-day avg</span> ·{" "}
          <span className="font-medium text-red-500">falling trendline / resistance</span> ·{" "}
          <span className="font-medium text-green-600">rising trendline / support</span> ·{" "}
          <span className="font-medium text-blue-500">your alerts</span>. Panels below: volume, then MACD.
        </p>
      </div>
          {/* What the chart is saying */}
          <section aria-labelledby="reading" className="mt-4">
            <h2 id="reading" className="mb-4 text-base font-semibold text-[var(--foreground)]">
              What the chart is saying
            </h2>
            {analysis.findings.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">No clear pattern or signal right now.</p>
            ) : (
              <ol className="flex flex-col gap-4">
                {analysis.findings.map((f, i) => (
                  <li key={f.id} className={i > 0 ? "border-t border-[var(--border)] pt-4" : ""}>
                    <p className="flex items-center gap-2 text-[15px] font-bold text-[var(--foreground)]">
                      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${DOT[f.direction]}`} />
                      {f.label}
                      <span className="text-xs font-normal text-[var(--muted)]">{f.direction}</span>
                    </p>
                    <p className="mt-1 text-[15px] leading-relaxed text-[var(--muted)]">{f.detail}</p>
                    {f.invalidation && (
                      <p className="mt-1 text-[15px] leading-relaxed text-[var(--foreground)]">
                        <strong className="font-bold">What would prove it wrong:</strong> {f.invalidation}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-4 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]">
              Chart patterns describe what price has done, not what it will do. They fail often, and news (such as
              earnings) usually matters more. This is not financial advice. Past performance is not a guarantee of
              future results.
            </p>
          </section>

          {/* Backtest */}
          {bt && (
            <section aria-labelledby="backtest" className="mt-6 border-t border-[var(--border)] pt-5">
              <h2 id="backtest" className="text-base font-semibold text-[var(--foreground)]">
                Backtest: what happened after each signal on {display}
              </h2>
              <p className="mt-1 mb-4 text-xs text-[var(--muted)]">
                {bt.bars} trading days ({bt.from} to {bt.to}). Average price change 5/10/20 days after each signal,
                and how often it moved the way the signal suggests, against the average change over any 5/10/20 days.
                With this little history each signal fired only a few times, so treat these as illustrative.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
                      <th className="py-2 pr-3 text-left font-semibold">Signal</th>
                      <th className="px-3 py-2 text-right font-semibold">Times</th>
                      {HORIZONS.map((h) => (
                        <th key={h} className="px-3 py-2 text-right font-semibold">
                          {h} days
                        </th>
                      ))}
                      <th className="py-2 pl-3 text-right font-semibold">Last fired</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                      <td className="py-2 pr-3">Any day (baseline)</td>
                      <td className="px-3 py-2 text-right">—</td>
                      {HORIZONS.map((h) => (
                        <td key={h} className="px-3 py-2 text-right">
                          {signed(bt.baseline[h])}
                        </td>
                      ))}
                      <td className="py-2 pl-3 text-right">—</td>
                    </tr>
                    {bt.rules.map((r) => (
                      <tr key={r.id} className="border-b border-[var(--border)] last:border-0">
                        <td className="py-2 pr-3 text-[var(--foreground)]">
                          <span aria-hidden="true" className={`mr-2 inline-block h-2 w-2 rounded-full ${DOT[r.direction]}`} />
                          {r.label}
                        </td>
                        <td className="px-3 py-2 text-right text-[var(--foreground)]">{r.signals}</td>
                        {HORIZONS.map((h) => {
                          const x = r.byHorizon[h];
                          return (
                            <td key={h} className="px-3 py-2 text-right text-[var(--foreground)]">
                              {x.n ? (
                                <>
                                  {signed(x.avgReturn)}
                                  <span className="block text-xs text-[var(--muted)]">
                                    {x.hitRate!.toFixed(0)}% right · n={x.n}
                                  </span>
                                </>
                              ) : (
                                <span className="text-[var(--muted)]">—</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="py-2 pl-3 text-right text-xs text-[var(--muted)]">{r.lastFired ?? "never"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

    </details>
  );
}
