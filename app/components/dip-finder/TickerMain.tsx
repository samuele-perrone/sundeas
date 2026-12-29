import { Suspense } from "react";
import SimpleChart from "@/app/components/charts/SimpleChart";
import TickerRead, { TickerReadSkeleton } from "@/app/components/charts/TickerRead";
import Advanced from "@/app/components/dip-finder/Advanced";
import { analyze } from "@/lib/technical/analysis";
import { getCandles } from "@/lib/technical/candles";
import type { Signal } from "@/lib/research/signals";

export interface Selected {
  display: string; // "MU", "VWRP"
  av: string; // Alpha Vantage symbol, "MU", "VWRP.LON"
  raw: string; // as stored/typed, for exchange detection
  name?: string;
}

const MIN_BARS = 40;
const money = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The middle column: is it worth buying on this dip, the simple chart, and the trader's view. */
export default async function TickerMain({
  sel,
  alertLevels,
  newsHint = null,
}: {
  sel: Selected;
  alertLevels: { level: number; direction: "above" | "below" }[];
  newsHint?: { signal: Signal; reason: string } | null;
}) {
  const r = await getCandles(sel.av);
  const c = r.candles;
  const analysis = c && c.length >= MIN_BARS ? analyze(c) : null;
  const last = c?.[c.length - 1];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-2xl font-bold text-[var(--foreground)]">{sel.name ?? sel.display}</h2>
        {sel.name && <span className="text-sm text-[var(--muted)]">{sel.display}</span>}
        {last && <span className="text-xl font-semibold text-[var(--foreground)]">{money(last.close)}</span>}
      </div>

      <Suspense key={sel.display} fallback={<TickerReadSkeleton display={sel.display} />}>
        <TickerRead display={sel.display} av={sel.av} raw={sel.raw} newsHint={newsHint} />
      </Suspense>

      {c ? (
        <section aria-labelledby="chart-title" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
          <h3 id="chart-title" className="mb-3 text-base font-semibold text-[var(--foreground)]">
            Price, last {Math.max(1, Math.round(c.length / 21))} months
            <span className="ml-2 text-xs font-normal text-[var(--muted)]">
              daily closes to {new Date(last!.time).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
            </span>
          </h3>
          <SimpleChart points={c.map((x) => ({ time: x.time, close: x.close }))} highLabel="highest" />
          {!analysis && (
            <p className="mt-2 text-xs text-[var(--muted)]">
              Only {c.length} trading days of history so far (it may have listed recently).
            </p>
          )}
        </section>
      ) : (
        <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm text-[var(--muted)]">
          No price history for {sel.display} right now: {r.error}
        </p>
      )}

      {c && analysis && <Advanced display={sel.display} candles={c} analysis={analysis} alerts={alertLevels} />}
    </>
  );
}

export function TickerMainSkeleton({ display }: { display: string }) {
  return (
    <div aria-busy="true">
      <p className="mb-4 text-2xl font-bold text-[var(--foreground)]">{display}</p>
      <TickerReadSkeleton display={display} />
      <div className="h-[320px] animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
    </div>
  );
}
