import { AlertForm, DeleteAlertButton } from "@/app/components/charts/AlertControls";
import MarketHours from "@/app/components/MarketHours";
import type { Selected } from "@/app/components/dip-finder/TickerMain";
import { exchangeFor } from "@/lib/market-hours";
import { getCompanyResearch } from "@/lib/research/research-cache";
import { getCandles } from "@/lib/technical/candles";

export interface AlertRow {
  id: string;
  ticker: string;
  direction: "above" | "below";
  level: number;
  active: boolean;
  triggered_at: string | null;
  triggered_price: number | null;
}

const money = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}%`;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-t border-[var(--border)] py-2.5 first:border-t-0 first:pt-0">
      <dt className="text-xs text-[var(--muted)]">{label}</dt>
      <dd className="text-sm text-[var(--foreground)]">{children}</dd>
    </div>
  );
}

/** Right sidebar: the key facts at a glance, then price alerts. */
export default async function TickerFacts({ sel, alerts }: { sel: Selected; alerts: AlertRow[] }) {
  const london = exchangeFor(sel.raw)?.id === "LSE";
  const [research, candles] = await Promise.all([london ? Promise.resolve(null) : getCompanyResearch(sel.display).catch(() => null), getCandles(sel.av)]);
  const c = candles.candles;
  const m = research?.metrics;
  const price = research?.quote?.price ?? c?.[c.length - 1].close ?? null;
  const day =
    research?.quote?.dayChangePct ?? (c && c.length > 1 ? ((c[c.length - 1].close - c[c.length - 2].close) / c[c.length - 2].close) * 100 : null);
  const useCandles = !m?.high52w || !m?.low52w;
  const high = useCandles ? (c ? Math.max(...c.map((x) => x.high)) : null) : m!.high52w!;
  const low = useCandles ? (c ? Math.min(...c.map((x) => x.low)) : null) : m!.low52w!;
  const span = useCandles && c ? `last ${Math.max(1, Math.round(c.length / 21))} months` : "past year";
  const recs = research?.analysts[0];
  const buy = recs ? recs.strongBuy + recs.buy : 0;
  const hold = recs?.hold ?? 0;
  const sell = recs ? recs.sell + recs.strongSell : 0;
  const total = buy + hold + sell;
  const earnings = research?.nextEarnings;
  const daysToEarnings = earnings
    ? Math.round((new Date(earnings.date).getTime() - new Date(new Date().toISOString().slice(0, 10)).getTime()) / 864e5)
    : null;
  const mine = alerts.filter((a) => a.ticker === sel.display);

  return (
    <>
      <section aria-labelledby="facts-title" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <h2 id="facts-title" className="mb-3 text-sm font-semibold text-[var(--foreground)]">
          {research?.profile?.name ?? sel.name ?? sel.display} at a glance
        </h2>
        <dl>
          {price != null && (
            <Row label="Price now">
              <span className="text-base font-semibold">{money(price)}</span>
              {day != null && (
                <span className={`ml-2 ${day >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{pct(day)} today</span>
              )}
            </Row>
          )}
          {price != null && high != null && low != null && high > low && (
            <Row label={`Range, ${span}`}>
              <div className="flex justify-between text-xs text-[var(--muted)]">
                <span>low {money(low)}</span>
                <span>high {money(high)}</span>
              </div>
              <div className="relative my-1.5 h-2 rounded-full bg-[var(--background)]" aria-hidden="true">
                <div
                  className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--surface)] bg-[var(--accent)]"
                  style={{ left: `${Math.min(100, Math.max(0, ((price - low) / (high - low)) * 100))}%` }}
                />
              </div>
              <span className="font-medium">{(((high - price) / high) * 100).toFixed(0)}% below its high</span>
            </Row>
          )}
          {m?.revenueGrowthYoY != null && (
            <Row label="Sales vs a year ago">
              <span className={m.revenueGrowthYoY >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}>
                {m.revenueGrowthYoY >= 0 ? "up" : "down"} {Math.abs(m.revenueGrowthYoY).toFixed(0)}%
              </span>
            </Row>
          )}
          {total > 0 && (
            <Row label="Analysts' ratings">
              <div className="my-1 flex h-2 overflow-hidden rounded-full" aria-hidden="true">
                <div className="bg-emerald-500" style={{ width: `${(buy / total) * 100}%` }} />
                <div className="bg-amber-400" style={{ width: `${(hold / total) * 100}%` }} />
                <div className="bg-red-500" style={{ width: `${(sell / total) * 100}%` }} />
              </div>
              <span>
                <strong>{buy}</strong> buy · {hold} hold · {sell} sell
              </span>
            </Row>
          )}
          {earnings && daysToEarnings != null && (
            <Row label="Next quarterly results">
              {new Date(earnings.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
              <span className="ml-1 text-[var(--muted)]">
                ({daysToEarnings <= 0 ? "today" : `in ${daysToEarnings} day${daysToEarnings > 1 ? "s" : ""}`})
              </span>
            </Row>
          )}
          <Row label="Market">
            <MarketHours ticker={sel.raw} />
          </Row>
        </dl>
      </section>

      <section aria-labelledby="alerts-title" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <h2 id="alerts-title" className="text-sm font-semibold text-[var(--foreground)]">
          Price alerts
        </h2>
        <p className="mt-1 mb-3 text-xs text-[var(--muted)]">
          An email when the price goes above or below your number. Checked daily at 08:00 UK time.
        </p>
        {price != null && <AlertForm ticker={sel.display} avSymbol={sel.av} suggestedLevel={price} />}
        {alerts.length > 0 && (
          <ul className="mt-3 flex flex-col divide-y divide-[var(--border)] border-t border-[var(--border)]">
            {[...mine, ...alerts.filter((a) => a.ticker !== sel.display)].map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="text-[var(--foreground)]">
                  <strong>{a.ticker}</strong> {a.direction} {money(Number(a.level))}
                  <span className="ml-1 text-xs text-[var(--muted)]">
                    {a.active ? "" : `· hit ${a.triggered_at ? new Date(a.triggered_at).toLocaleDateString("en-GB") : ""}`}
                  </span>
                </span>
                <DeleteAlertButton id={a.id} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export function TickerFactsSkeleton() {
  return <div aria-busy="true" className="h-[340px] animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />;
}
