import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import ChartView, { type ChartOverlay } from "@/app/components/charts/ChartView";
import { AlertForm, DeleteAlertButton } from "@/app/components/charts/AlertControls";
import MarketHours from "@/app/components/MarketHours";
import SuggestionDisclaimer from "@/app/components/SuggestionDisclaimer";
import TickerRead, { TickerReadSkeleton } from "@/app/components/charts/TickerRead";
import { createAdminClient } from "@/lib/supabase/admin";
import { DIP_THRESHOLD } from "@/lib/research/dip";
import type { DipScanRow } from "@/lib/research/dip-scan";
import { getSuperadmin } from "@/lib/auth/superadmin";
import { analyze, type Analysis, type Direction } from "@/lib/technical/analysis";
import { backtest, HORIZONS } from "@/lib/technical/backtest";
import { getCandles } from "@/lib/technical/candles";
import type { Candle } from "@/lib/technical/indicators";
import { chartSymbol } from "@/lib/technical/symbols";

export const metadata = { title: "Charts" };

const MAX_SCAN = 8; // each uncached ticker costs one Alpha Vantage call (25/day on the free tier)
const MIN_BARS = 40;

const BIAS: Record<Direction, { label: string; className: string }> = {
  bullish: { label: "Leaning bullish", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300" },
  bearish: { label: "Leaning bearish", className: "bg-red-100 text-red-800 dark:bg-red-400/15 dark:text-red-300" },
  neutral: { label: "No clear lean", className: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300" },
};
const DOT: Record<Direction, string> = { bullish: "bg-emerald-500", bearish: "bg-red-500", neutral: "bg-amber-500" };

const money = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (n: number | null | undefined, digits = 1) =>
  n == null ? "—" : `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(digits)}%`;

export default async function ChartsPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const admin = await getSuperadmin();
  if (!admin) notFound(); // testing feature: invisible to everyone else

  const { supabase, user } = admin;
  const { t } = await searchParams;
  const typed = t && /^[A-Za-z0-9.]{1,12}$/.test(t) ? t.toUpperCase() : null;

  // Tickers to offer: holdings, the latest briefing's potential buys, and whatever was typed.
  const { data: portfolios } = await supabase.from("portfolios").select("id").eq("user_id", user.id);
  const ids = (portfolios ?? []).map((p) => p.id);
  const [{ data: holdings }, { data: latest }, { data: alerts }] = await Promise.all([
    ids.length ? supabase.from("holdings").select("ticker").in("portfolio_id", ids) : Promise.resolve({ data: [] as { ticker: string }[] }),
    ids.length
      ? supabase.from("insights").select("market_context").in("portfolio_id", ids).order("generated_at", { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("price_alerts").select("*").order("created_at", { ascending: false }),
  ]);
  // Latest dip-finder results (written daily by /api/dip-scan; read with the service role after the superadmin check).
  const admin2 = createAdminClient();
  const { data: lastScan } = await admin2.from("dip_scans").select("scanned_on").order("scanned_on", { ascending: false }).limit(1).maybeSingle();
  const { data: scanRows } = lastScan
    ? await admin2.from("dip_scans").select("data").eq("scanned_on", lastScan.scanned_on)
    : { data: [] as { data: DipScanRow }[] };
  const rank = (r: DipScanRow) => (r.preVerdict === "avoid" ? 2 : r.stillFalling ? 1 : 0);
  const dips = ((scanRows ?? []).map((r) => r.data as DipScanRow))
    .filter((r) => r.drawdownPct >= DIP_THRESHOLD)
    .sort((a, b) => rank(a) - rank(b) || b.drawdownPct - a.drawdownPct)
    .slice(0, 12);

  const ideas = ((latest?.market_context as { suggestions?: { exampleTicker?: string | null }[] } | null)?.suggestions ?? [])
    .map((s) => s.exampleTicker)
    .filter((x): x is string => !!x);

  const universe = new Map<string, { display: string; av: string; raw: string; source: string }>();
  const add = (raw: string, source: string) => {
    const s = chartSymbol(raw);
    if (!universe.has(s.display)) universe.set(s.display, { ...s, raw, source });
  };
  if (typed) add(typed, "searched");
  for (const h of holdings ?? []) add(h.ticker, "holding");
  for (const x of ideas) add(x, "potential buy");
  const list = [...universe.values()].slice(0, MAX_SCAN);
  const selected = list.find((x) => x.display === (typed ?? "")) ?? list[0];

  // Fetch sequentially (Alpha Vantage allows 1 request/second); cached for 12h after the first load.
  const data = new Map<string, { candles: Candle[]; analysis: Analysis | null } | { error: string }>();
  for (const x of list) {
    const r = await getCandles(x.av);
    data.set(x.display, r.candles ? { candles: r.candles, analysis: r.candles.length >= MIN_BARS ? analyze(r.candles) : null } : { error: r.error });
  }

  const sel = selected ? data.get(selected.display) : undefined;
  const selCandles = sel && "candles" in sel ? sel.candles : null;
  const selAnalysis = sel && "candles" in sel ? sel.analysis : null;
  const bt = selCandles && selCandles.length >= MIN_BARS ? backtest(selCandles) : null;
  const selAlerts = (alerts ?? []).filter((a) => a.ticker === selected?.display && a.active);

  const overlay: ChartOverlay | null =
    selCandles && selAnalysis
      ? {
          sma20: selAnalysis.indicators.sma20,
          sma50: selAnalysis.indicators.sma50,
          macdLine: selAnalysis.indicators.macd.line,
          macdSignal: selAnalysis.indicators.macd.signal,
          macdHist: selAnalysis.indicators.macd.histogram,
          trendlines: selAnalysis.trendlines.map((tl) => ({
            kind: tl.kind,
            from: { time: selCandles[tl.from.index].time, price: tl.from.price },
            to: { time: selCandles[tl.to.index].time, price: tl.to.price },
          })),
          // The 3 strongest levels either side keeps the chart readable.
          levels: [...selAnalysis.levels].sort((a, b) => b.touches - a.touches).slice(0, 4),
          alerts: selAlerts.map((a) => ({ level: Number(a.level), direction: a.direction })),
        }
      : null;

  const nearest = selAnalysis?.levels
    .filter((l) => l.kind === "resistance")
    .sort((a, b) => a.price - b.price)[0]?.price;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-6 flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-[var(--foreground)]">Charts</h1>
        <p className="text-sm text-[var(--muted)]">
          Find stocks that have dropped, then check whether there&apos;s confirmation (it&apos;s stopped falling, good
          news, a growing business, analysts agree) before buying. Only visible to you while it&apos;s being tested.
        </p>
      </div>

      {/* Dip finder */}
      <section aria-labelledby="dip-finder" className="mb-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="dip-finder" className="text-base font-semibold text-[var(--foreground)]">
            Dip finder: big drops among well-known stocks
          </h2>
          {lastScan && (
            <span className="text-xs text-[var(--muted)]">
              Scanned {new Date(lastScan.scanned_on).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} · tap one to check it
            </span>
          )}
        </div>
        {dips.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            {lastScan ? "No stock on the list is 15% or more below its 52-week high today." : "The first scan runs at 07:30 UK time on the next weekday morning."}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--border)]">
            {dips.map((d) => {
              const status =
                d.preVerdict === "avoid"
                  ? { text: "Still falling: making new lows", cls: "text-red-700 dark:text-red-400" }
                  : d.stillFalling
                    ? { text: "Hasn't turned yet", cls: "text-amber-700 dark:text-amber-400" }
                    : { text: "Starting to turn: check the news", cls: "text-emerald-700 dark:text-emerald-400" };
              return (
                <li key={d.ticker}>
                  <Link
                    href={`/charts?t=${encodeURIComponent(d.ticker)}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 hover:bg-[var(--background)]"
                  >
                    <span className="min-w-[10rem]">
                      <span className="font-bold text-[var(--foreground)]">{d.ticker}</span>{" "}
                      <span className="text-sm text-[var(--muted)]">{d.name}</span>
                    </span>
                    <span className="text-sm font-semibold text-[var(--foreground)]">−{d.drawdownPct.toFixed(0)}% from high</span>
                    <span className="text-sm text-[var(--muted)]">
                      5 days {signed(d.return5d)} · today {signed(d.dayChangePct)}
                      {d.revenueGrowthYoY != null && ` · revenue ${signed(d.revenueGrowthYoY, 0)} YoY`}
                    </span>
                    <span className={`text-sm font-medium ${status.cls}`}>{status.text}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Ticker picker */}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {list.map((x) => (
          <Link
            key={x.display}
            href={`/charts?t=${encodeURIComponent(x.display)}`}
            className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-semibold ${
              x.display === selected?.display
                ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
                : "border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--surface)]"
            }`}
          >
            {x.display}
            <span className="text-xs font-normal text-[var(--muted)]">{x.source}</span>
          </Link>
        ))}
        <form action="/charts" className="flex items-center gap-2">
          <label htmlFor="ticker-search" className="sr-only">
            Chart another ticker
          </label>
          <input
            id="ticker-search"
            name="t"
            placeholder="Any ticker, e.g. MU"
            pattern="[A-Za-z0-9.]{1,12}"
            className="h-9 w-40 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 text-sm text-[var(--foreground)]"
          />
          <button type="submit" className="h-9 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-white">
            Chart
          </button>
        </form>
      </div>

      {!selected && <p className="text-sm text-[var(--muted)]">Add a holding or search for a ticker to start.</p>}

      {selected && sel && "error" in sel && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm text-[var(--muted)]">
          No price data for {selected.display} right now: {sel.error}
        </div>
      )}

      {selected && selCandles && !selAnalysis && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm text-[var(--muted)]">
          {selected.display} has only {selCandles.length} trading days of history (it may have listed recently). Chart
          reading needs at least {MIN_BARS} days, so check back later.
        </div>
      )}

      {selected && selCandles && selAnalysis && overlay && (
        <>
          {/* Is it worth buying on this dip? (news-led check, streams in) */}
          <Suspense key={selected.display} fallback={<TickerReadSkeleton display={selected.display} />}>
            <TickerRead display={selected.display} av={selected.av} raw={selected.raw} />
          </Suspense>

          {/* Chart */}
          <section aria-labelledby="chart-title" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 id="chart-title" className="text-lg font-bold text-[var(--foreground)]">
                  {selected.display}
                </h2>
                <span className="text-lg font-semibold text-[var(--foreground)]">{money(selAnalysis.lastClose)}</span>
                <span className="text-xs text-[var(--muted)]">close {selAnalysis.lastTime}</span>
                <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${BIAS[selAnalysis.bias].className}`}>
                  {BIAS[selAnalysis.bias].label}
                </span>
              </div>
              <MarketHours ticker={selected.raw} />
            </div>
            <ChartView candles={selCandles} overlay={overlay} />
            <p className="mt-2 text-xs text-[var(--muted)]">
              Lines: <span className="font-medium text-amber-600">20-day avg</span> ·{" "}
              <span className="font-medium text-violet-600">50-day avg</span> ·{" "}
              <span className="font-medium text-red-500">falling trendline / resistance</span> ·{" "}
              <span className="font-medium text-green-600">rising trendline / support</span> ·{" "}
              <span className="font-medium text-blue-500">your alerts</span>. Panels below: volume, then MACD.
            </p>
          </section>

          <details className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <summary className="cursor-pointer py-1 text-base font-semibold text-[var(--foreground)]">
            For chart readers: patterns and backtest
          </summary>
          {/* What the chart is saying */}
          <section aria-labelledby="reading" className="mt-4">
            <h2 id="reading" className="mb-4 text-base font-semibold text-[var(--foreground)]">
              What the chart is saying
            </h2>
            {selAnalysis.findings.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">No clear pattern or signal right now.</p>
            ) : (
              <ol className="flex flex-col gap-4">
                {selAnalysis.findings.map((f, i) => (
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
                Backtest: what happened after each signal on {selected.display}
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

          {/* Alerts */}
          <section aria-labelledby="alerts" className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <h2 id="alerts" className="text-base font-semibold text-[var(--foreground)]">
              Price alerts
            </h2>
            <p className="mt-1 mb-4 text-xs text-[var(--muted)]">
              Checked once a day against the latest close during the 08:00 UK sync, then emailed to you. Not live.
            </p>
            <AlertForm
              ticker={selected.display}
              avSymbol={selected.av}
              suggestedLevel={nearest ?? selAnalysis.lastClose}
            />
            {(alerts ?? []).length > 0 && (
              <ul className="mt-5 flex flex-col divide-y divide-[var(--border)] border-t border-[var(--border)]">
                {(alerts ?? []).map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className="text-[var(--foreground)]">
                      <strong>{a.ticker}</strong> closes {a.direction} {money(Number(a.level))}
                      <span className="ml-2 text-xs text-[var(--muted)]">
                        {a.active
                          ? "active"
                          : `triggered ${a.triggered_at ? new Date(a.triggered_at).toLocaleDateString("en-GB") : ""} at ${money(Number(a.triggered_price))}`}
                      </span>
                    </span>
                    <DeleteAlertButton id={a.id} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {/* Scanner */}
      {list.length > 0 && (
        <section aria-labelledby="scanner" className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 id="scanner" className="mb-4 text-base font-semibold text-[var(--foreground)]">
            Scanner: setups across your list today
          </h2>
          <ul className="flex flex-col divide-y divide-[var(--border)]">
            {list.map((x) => {
              const d = data.get(x.display);
              const a = d && "candles" in d ? d.analysis : null;
              const c = d && "candles" in d ? d.candles : null;
              const chg5 = c && c.length > 5 ? ((c[c.length - 1].close - c[c.length - 6].close) / c[c.length - 6].close) * 100 : null;
              return (
                <li key={x.display} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
                  <Link href={`/charts?t=${encodeURIComponent(x.display)}`} className="flex min-w-[8rem] items-center gap-2 py-1 font-bold text-[var(--foreground)] hover:text-[var(--accent)]">
                    {a && <span aria-hidden="true" className={`h-2 w-2 rounded-full ${DOT[a.bias]}`} />}
                    {x.display}
                    <span className="text-xs font-normal text-[var(--muted)]">{x.source}</span>
                  </Link>
                  <span className="flex-1 text-sm text-[var(--muted)]">
                    {a
                      ? a.findings.filter((f) => f.direction !== "neutral").map((f) => f.label).join(" · ") || "No clear setup"
                      : d && "error" in d
                        ? "No data right now"
                        : "Not enough history"}
                  </span>
                  <span className="text-sm text-[var(--foreground)]">
                    {a ? money(a.lastClose) : "—"} <span className="text-xs text-[var(--muted)]">5d {signed(chg5)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="mt-6">
        <SuggestionDisclaimer />
      </div>
    </div>
  );
}
