import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import SuggestionDisclaimer from "@/app/components/SuggestionDisclaimer";
import TickerFacts, { TickerFactsSkeleton, type AlertRow } from "@/app/components/dip-finder/TickerFacts";
import TickerMain, { TickerMainSkeleton, type Selected } from "@/app/components/dip-finder/TickerMain";
import TickerSearch from "@/app/components/dip-finder/TickerSearch";
import { OVERALL_STYLE, SignalPill, SignalsLegend } from "@/app/components/dip-finder/Signals";
import { combine, type Signal } from "@/lib/research/signals";
import { getSuperadmin } from "@/lib/auth/superadmin";
import { DIP_THRESHOLD } from "@/lib/research/dip";
import { UNIVERSE, type DipScanRow } from "@/lib/research/dip-scan";
import { createAdminClient } from "@/lib/supabase/admin";
import { chartSymbol } from "@/lib/technical/symbols";

export const metadata = { title: "Dip finder" };

const MAX_LIST = 8;

/**
 * Dip finder. Desktop and tablet landscape (≥1024px): three columns — left: search, your stocks and
 * today's drops; middle: the selected company's dip check and chart; right: facts at a glance and
 * price alerts. Sidebars stay put while the middle scrolls. Phones / tablet portrait: one column.
 * Clicking a company is a client-side navigation; the middle and right panels stream in under
 * Suspense (keyed by ticker), so the page shell never reloads.
 */
export default async function DipFinderPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const admin = await getSuperadmin();
  if (!admin) notFound(); // testing feature: invisible to everyone else

  const { supabase, user } = admin;
  const { t } = await searchParams;
  const typed = t && /^[A-Za-z0-9.]{1,12}$/.test(t) ? t.toUpperCase() : null;

  const { data: portfolios } = await supabase.from("portfolios").select("id").eq("user_id", user.id);
  const ids = (portfolios ?? []).map((p) => p.id);
  const service = createAdminClient();
  const [{ data: holdings }, { data: latest }, { data: alerts }, { data: lastScan }] = await Promise.all([
    ids.length ? supabase.from("holdings").select("ticker").in("portfolio_id", ids) : Promise.resolve({ data: [] as { ticker: string }[] }),
    ids.length
      ? supabase.from("insights").select("market_context").in("portfolio_id", ids).order("generated_at", { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("price_alerts").select("id, ticker, direction, level, active, triggered_at, triggered_price").order("created_at", { ascending: false }),
    service.from("dip_scans").select("scanned_on").order("scanned_on", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const { data: scanRows } = lastScan
    ? await service.from("dip_scans").select("data").eq("scanned_on", lastScan.scanned_on)
    : { data: [] as { data: DipScanRow }[] };

  // Rows scanned before the price-trend signal existed fall back to the old status.
  const trendOf = (d: DipScanRow): Signal => d.trend ?? (d.preVerdict === "avoid" ? "sell" : d.stillFalling ? "neutral" : "buy");
  const ORDER = { "both-buy": 0, mixed: 1, pending: 2, "both-sell": 3 } as const;
  const rank = (d: DipScanRow) => ORDER[combine(d.newsSignal ?? null, trendOf(d)).overall];
  const dips = (scanRows ?? [])
    .map((r) => r.data as DipScanRow)
    .filter((r) => r.drawdownPct >= DIP_THRESHOLD)
    .sort((a, b) => rank(a) - rank(b) || b.drawdownPct - a.drawdownPct)
    .slice(0, 20);

  // Your stocks: holdings and the latest briefing's potential buys.
  const ideas = ((latest?.market_context as { suggestions?: { exampleTicker?: string | null }[] } | null)?.suggestions ?? [])
    .map((s) => s.exampleTicker)
    .filter((x): x is string => !!x);
  const mine = new Map<string, Selected>();
  for (const raw of [...(holdings ?? []).map((h) => h.ticker), ...ideas]) {
    const s = chartSymbol(raw);
    if (!mine.has(s.display)) mine.set(s.display, { ...s, raw });
  }
  const list = [...mine.values()].slice(0, MAX_LIST);

  const pick = (raw: string): Selected => {
    const s = chartSymbol(raw);
    return mine.get(s.display) ?? { ...s, raw, name: UNIVERSE[s.display] };
  };
  const selected: Selected | null = typed ? pick(typed) : dips[0] ? pick(dips[0].ticker) : list[0] ?? null;
  if (selected && !selected.name && UNIVERSE[selected.display]) selected.name = UNIVERSE[selected.display];

  // The morning news signal for the selected company, so the list and the check agree.
  const selRow = selected ? (scanRows ?? []).map((r) => r.data as DipScanRow).find((d) => d.ticker === selected.display) : undefined;
  const newsHint = selRow?.newsSignal ? { signal: selRow.newsSignal, reason: selRow.newsReason ?? "" } : null;

  const alertRows = (alerts ?? []) as AlertRow[];
  const alertLevels = alertRows
    .filter((a) => a.active && a.ticker === selected?.display)
    .map((a) => ({ level: Number(a.level), direction: a.direction }));


  const chip = (s: Selected) => (
    <Link
      key={s.display}
      href={`/dip-finder?t=${encodeURIComponent(s.display)}`}
      className={`inline-flex h-9 items-center rounded-full border px-3 text-sm font-semibold ${
        s.display === selected?.display
          ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
          : "border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--background)]"
      }`}
    >
      {s.display}
    </Link>
  );

  const dropsList = (
    <>
            {lastScan && (
              <p className="mt-1 text-xs text-[var(--muted)]">
                Scanned {new Date(lastScan.scanned_on).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, well-known US
                companies 15%+ below their 1-year high
              </p>
            )}
            <div className="mt-2 rounded-lg bg-[var(--background)] p-2.5">
              <SignalsLegend />
            </div>
            {dips.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--muted)]">{lastScan ? "No big drops today." : "The first scan runs at 07:30 UK time on the next weekday."}</p>
            ) : (
              <ul className="mt-2 flex flex-col">
                {dips.map((d) => {
                  const trend = trendOf(d);
                  const c = combine(d.newsSignal ?? null, trend);
                  const active = d.ticker === selected?.display;
                  return (
                    <li key={d.ticker}>
                      <Link
                        href={`/dip-finder?t=${encodeURIComponent(d.ticker)}`}
                        aria-current={active ? "page" : undefined}
                        className={`-mx-2 flex flex-col gap-1 rounded-lg px-2 py-2.5 ${active ? "bg-[var(--accent)]/10" : "hover:bg-[var(--background)]"}`}
                      >
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate font-semibold text-[var(--foreground)]">{d.name}</span>
                          <span className="shrink-0 text-sm font-semibold text-[var(--foreground)]">−{d.drawdownPct.toFixed(0)}%</span>
                        </span>
                        <span className="text-xs text-[var(--muted)]">
                          {d.ticker} · {d.drawdownPct.toFixed(0)}% below its 1-year high
                        </span>
                        <span className="flex flex-wrap items-center gap-1.5">
                          <SignalPill label="News" signal={d.newsSignal ?? null} />
                          <SignalPill label="Price" signal={trend} />
                        </span>
                        <span className={`rounded-md border px-2 py-1 text-xs font-semibold ${OVERALL_STYLE[c.overall]}`}>{c.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
    </>
  );

  return (
    <div className="mx-auto w-full max-w-[1700px] px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="text-2xl font-bold text-[var(--foreground)]">Dip finder</h1>
        <p className="text-sm text-[var(--muted)]">
          Big price drops, checked for signs they&apos;ll recover. Only visible to you while it&apos;s being tested.
        </p>
      </div>

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(240px,300px)_minmax(0,1fr)_minmax(260px,320px)] lg:items-start">
        {/* Left sidebar */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:pr-1">
          <TickerSearch />

          {list.length > 0 && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <h2 className="mb-2 text-sm font-semibold text-[var(--foreground)]">Your stocks</h2>
              <div className="flex flex-wrap gap-2">{list.map(chip)}</div>
            </div>
          )}

          {/* Today's drops: always open from 1024px up; folds away on phones once a company is picked */}
          <details open={!typed} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 lg:hidden">
            <summary className="cursor-pointer text-sm font-semibold text-[var(--foreground)]">
              Today&apos;s dips <span className="font-normal text-[var(--muted)]">({dips.length})</span>
            </summary>
            {dropsList}
          </details>
          <section aria-labelledby="drops-title" className="hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 lg:block">
            <h2 id="drops-title" className="text-sm font-semibold text-[var(--foreground)]">
              Today&apos;s dips <span className="font-normal text-[var(--muted)]">({dips.length})</span>
            </h2>
            {dropsList}
          </section>
        </aside>

        {/* Middle: the selected company */}
        <main className="min-w-0">
          {selected ? (
            <Suspense key={selected.display} fallback={<TickerMainSkeleton display={selected.name ?? selected.display} />}>
              <TickerMain sel={selected} alertLevels={alertLevels} newsHint={newsHint} />
            </Suspense>
          ) : (
            <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm text-[var(--muted)]">
              Pick a company on the left, or search for one by its ticker symbol.
            </p>
          )}
          <div className="mt-6">
            <SuggestionDisclaimer />
          </div>
        </main>

        {/* Right sidebar */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:pl-1">
          {selected && (
            <Suspense key={`facts-${selected.display}`} fallback={<TickerFactsSkeleton />}>
              <TickerFacts sel={selected} alerts={alertRows} />
            </Suspense>
          )}
          <details className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm leading-relaxed text-[var(--foreground)]">
            <summary className="cursor-pointer font-semibold">How this works</summary>
            <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5">
              <li>
                A <strong>dip</strong> is a stock trading 15% or more below its highest price of the past year.
              </li>
              <li>Cheap isn&apos;t enough: a falling price can get much cheaper (a &ldquo;falling knife&rdquo;).</li>
              <li>
                So four things are checked: it has <strong>stopped falling</strong>, the <strong>news is good</strong>, the company is{" "}
                <strong>still growing</strong>, and <strong>analysts</strong> recommend it.
              </li>
              <li>All four is a good sign, not a guarantee.</li>
            </ul>
          </details>
        </aside>
      </div>
    </div>
  );
}
