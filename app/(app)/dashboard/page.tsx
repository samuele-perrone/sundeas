import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import SyncButton from "@/app/components/SyncButton";
import DisconnectButton from "@/app/components/DisconnectButton";
import SignalBadge from "@/app/components/SignalBadge";
import SuggestionDisclaimer from "@/app/components/SuggestionDisclaimer";
import { displayTicker } from "@/lib/t212";
import MarketHours from "@/app/components/MarketHours";
import BriefingItem from "@/app/components/BriefingItem";
import MarketMovers from "@/app/components/MarketMovers";
import type { MarketMover } from "@/lib/research/market-movers";
import type { HoldingSignal, IdeaOutlook } from "@/lib/insights";

export const metadata = { title: "Dashboard" };


export default async function PortfolioPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).maybeSingle();
  const isSuperadmin = profile?.role === "superadmin"; // Charts links are superadmin-only while testing

  const { data: portfolios } = await supabase
    .from("portfolios")
    .select("id, name, source")
    .eq("user_id", user!.id);

  const t212Portfolio = portfolios?.find((p) => p.source === "trading212");

  if (!portfolios || portfolios.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center gap-4 px-6 py-24 text-center">
        <h1 className="text-2xl font-bold text-[var(--foreground)]">Set up your portfolio</h1>
        <p className="max-w-md text-[var(--muted)]">
          Connect Trading 212 with a read-only API key, or add what you hold by hand. Your first briefing,
          with news on each holding, a signal for each and ideas to research, arrives the next morning.
        </p>
        <Link
          href="/settings"
          className="rounded-xl bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
        >
          Go to Settings →
        </Link>
      </div>
    );
  }

  const portfolioIds = portfolios.map((p) => p.id);

  // Latest briefing per portfolio (Trading 212 and manual each get their own).
  const latestPerPortfolio = (
    await Promise.all(
      portfolioIds.map((id) =>
        supabase
          .from("insights")
          .select("market_context, generated_at")
          .eq("portfolio_id", id)
          .order("generated_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      )
    )
  )
    .map((r) => r.data)
    .filter((x) => x !== null)
    .sort((a, b) => b.generated_at.localeCompare(a.generated_at));
  const latestInsight = latestPerPortfolio[0] ?? null;

  const insight = latestInsight?.market_context as {
    marketContext: string;
    assessment: string;
    recommendation: string;
    riskNote: string;
    suggestions?: { title: string; reason: string; exampleTicker?: string | null; exampleName?: string; outlook?: IdeaOutlook }[];
    holdingSignals?: HoldingSignal[];
    marketMovers?: MarketMover[];
  } | null;

  // Match on the display form so "VWRP" (AI output) and "VWRPl" (T212 ticker) line up.
  const allSignals = latestPerPortfolio.flatMap((i) => (i.market_context as { holdingSignals?: HoldingSignal[] } | null)?.holdingSignals ?? []);
  const signalMap = new Map(allSignals.map((s) => [displayTicker(s.ticker).toUpperCase(), s]));

  const { data: holdings } = await supabase
    .from("holdings")
    .select("id, ticker, name, quantity, avg_buy_price, current_price, target_weight, last_synced_at")
    .in("portfolio_id", portfolioIds)
    .order("current_price", { ascending: false });

  const tracked = (holdings ?? []).filter((h) => h.quantity != null);
  const watching = (holdings ?? []).filter((h) => h.quantity == null);

  const totalValue = tracked.reduce((sum, h) => sum + h.quantity * (h.current_price ?? 0), 0);

  const lastSync = tracked[0]?.last_synced_at
    ? new Date(tracked[0].last_synced_at).toLocaleString("en-GB", {
        day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London",
      })
    : null;

  const bareTicker = (ticker: string) => ticker.split("_")[0];

  const { data: newsItems } = holdings?.length
    ? await supabase
        .from("news_items")
        .select("ticker, headline, url, source, published_at")
        .in("ticker", [...new Set(holdings.map((h) => bareTicker(h.ticker)))])
        .order("published_at", { ascending: false })
        .limit(20)
    : { data: [] };

  const newsByTicker = new Map<string, typeof newsItems>();
  for (const item of newsItems ?? []) {
    const list = newsByTicker.get(item.ticker) ?? [];
    if (list.length < 3) list.push(item);
    newsByTicker.set(item.ticker, list);
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Header */}
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)]">
            {portfolios.map((p) => p.name).join(" + ")}
          </h1>
          {lastSync && (
            <p className="mt-1 text-xs text-[var(--muted)]">Last synced {lastSync}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {t212Portfolio && <DisconnectButton portfolioId={t212Portfolio.id} />}
          {t212Portfolio && <SyncButton portfolioId={t212Portfolio.id} />}
          <Link
            href="/settings"
            className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface)]"
          >
            Manage holdings
          </Link>
        </div>
      </div>

      {/* Summary cards */}
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-xs font-medium text-[var(--muted)]">Total value</p>
          <p className="mt-1 text-2xl font-bold text-[var(--foreground)]">
            £{totalValue.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-xs font-medium text-[var(--muted)]">Holdings</p>
          <p className="mt-1 text-2xl font-bold text-[var(--foreground)]">
            {tracked.length}{watching.length > 0 ? ` + ${watching.length} watching` : ""}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-xs font-medium text-[var(--muted)]">Total P&amp;L</p>
          <p className="mt-1 text-2xl font-bold text-[var(--foreground)]">
            {(() => {
              const pnl = tracked.reduce((sum, h) => {
                const cost = h.quantity * (h.avg_buy_price ?? 0);
                const value = h.quantity * (h.current_price ?? 0);
                return sum + (value - cost);
              }, 0);
              const sign = pnl >= 0 ? "+" : "−";
              return (
                <span className={pnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
                  {sign}£{Math.abs(pnl).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              );
            })()}
          </p>
        </div>
      </div>

      {/* Holdings table */}
      {holdings && holdings.length > 0 ? (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border)]">
                <th className="px-4 py-3 text-left text-xs sm:px-5 font-semibold text-[var(--muted)]">Ticker</th>
                <th className="hidden px-5 py-3 text-right text-xs font-semibold text-[var(--muted)] lg:table-cell">Quantity</th>
                <th className="hidden px-5 py-3 text-right text-xs font-semibold text-[var(--muted)] lg:table-cell">Current price</th>
                <th className="px-5 py-3 text-right text-xs font-semibold text-[var(--muted)]">Value</th>
                <th className="hidden px-5 py-3 text-right text-xs font-semibold text-[var(--muted)] sm:table-cell">Allocation</th>
                <th className="px-5 py-3 text-right text-xs font-semibold text-[var(--muted)]">P&amp;L</th>
              </tr>
            </thead>
            <tbody>
              {[...tracked, ...watching].map((h, i) => {
                const signal = signalMap.get(displayTicker(h.ticker).toUpperCase());
                const isTracked = h.quantity != null;
                const value = isTracked ? h.quantity * (h.current_price ?? 0) : 0;
                const alloc = isTracked && totalValue > 0 ? (value / totalValue) * 100 : 0;
                const pnl = isTracked ? h.quantity * ((h.current_price ?? 0) - (h.avg_buy_price ?? 0)) : 0;
                const pnlPct = isTracked && h.avg_buy_price
                  ? (((h.current_price ?? 0) - h.avg_buy_price) / h.avg_buy_price) * 100
                  : 0;
                const drift = isTracked && h.target_weight ? alloc - h.target_weight : null;

                return (
                  <tr
                    key={h.id}
                    className={`border-b border-[var(--border)] last:border-0 ${i % 2 === 1 ? "bg-[var(--background)]/40" : ""}`}
                  >
                    <td className="px-4 py-3.5 sm:px-5">
                      <span className="font-semibold text-[var(--foreground)]">{displayTicker(h.name ?? h.ticker)}</span>
                      <span className="ml-2 hidden text-xs text-[var(--muted)] sm:inline">{h.ticker}</span>
                      {signal && <span className="ml-2"><SignalBadge verdict={signal.verdict} /></span>}
                      {!isTracked && (
                        <span className="ml-2 rounded-full bg-[var(--background)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                          watching
                        </span>
                      )}
                      <MarketHours ticker={h.ticker} className="mt-1 flex" />
                    </td>
                    <td className="hidden px-5 py-3.5 text-right text-[var(--foreground)] lg:table-cell">
                      {isTracked ? h.quantity.toLocaleString("en-GB", { maximumFractionDigits: 4 }) : "—"}
                    </td>
                    <td className="hidden px-5 py-3.5 text-right text-[var(--foreground)] lg:table-cell">
                      {isTracked ? `£${(h.current_price ?? 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—"}
                    </td>
                    <td className="px-5 py-3.5 text-right font-medium text-[var(--foreground)]">
                      {isTracked ? `£${value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—"}
                    </td>
                    <td className="hidden px-5 py-3.5 text-right sm:table-cell">
                      {isTracked ? (
                        <>
                          <span className="text-[var(--foreground)]">{alloc.toFixed(1)}%</span>
                          {drift !== null && (
                            <span className={`ml-2 text-xs ${Math.abs(drift) > 5 ? "text-red-500" : "text-[var(--muted)]"}`}>
                              ({drift > 0 ? "+" : ""}{drift.toFixed(1)}%)
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-[var(--muted)]">{h.target_weight ? `target ${h.target_weight}%` : "—"}</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {isTracked ? (
                        <>
                          <span className={pnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
                            {pnl >= 0 ? "+" : "−"}£{Math.abs(pnl).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                          <span className={`block text-xs sm:ml-1 sm:inline ${pnlPct >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
                            ({pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(1).replace("-", "−")}%)
                          </span>
                        </>
                      ) : (
                        <span className="text-[var(--muted)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-[var(--muted)]">No holdings found yet.</p>
      )}

      <p className="mt-6 text-xs text-[var(--muted)]">
        Prices are updated when you sync and may be delayed. Do not rely on them for trading decisions. Market open/close times are UK time and exclude pre- and after-hours trading.
      </p>

      {/* Your holdings: signal + why it could rise / what could hold it back (same layout as the email) */}
      {allSignals.length > 0 && (
        <section aria-labelledby="your-holdings" className="mt-8 flex flex-col gap-4">
          <h2 id="your-holdings" className="text-base font-semibold text-[var(--foreground)]">
            Your holdings: what could move them
          </h2>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <ol className="flex flex-col gap-5">
              {[...tracked, ...watching]
                .map((h) => ({ h, signal: signalMap.get(displayTicker(h.ticker).toUpperCase()) }))
                .filter((x): x is { h: typeof x.h; signal: HoldingSignal } => !!x.signal)
                .map(({ h, signal }, i) => (
                  <BriefingItem
                    key={h.id}
                    index={i + 1}
                    name={displayTicker(h.name ?? h.ticker)}
                    marketTicker={h.ticker}
                    verdict={signal.verdict}
                    body={signal.rationale}
                    outlook={
                      signal.upside && signal.risks && signal.tone
                        ? {
                            tone: signal.tone,
                            upside: signal.upside,
                            risks: signal.risks,
                            trend7d: signal.trend7d ?? null,
                            trend30d: signal.trend30d ?? null,
                            news: [], // the holding's news is in "Recent news" below
                          }
                        : null
                    }
                  />
                ))}
            </ol>
            <SuggestionDisclaimer />
          </div>
        </section>
      )}

      {/* Market movers: the day's biggest stories across the market (same list as the email) */}
      {insight?.marketMovers && insight.marketMovers.length > 0 && (
        <section aria-labelledby="market-movers" className="mt-8 flex flex-col gap-4">
          <h2 id="market-movers" className="text-base font-semibold text-[var(--foreground)]">
            Market movers: today&apos;s biggest stories
          </h2>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <MarketMovers movers={insight.marketMovers} chartLinks={isSuperadmin} />
            <p className="mt-5 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]">
              Picked by AI from today&apos;s market news (CNBC, Reuters and the largest companies&apos; news feeds).
            </p>
            <SuggestionDisclaimer />
          </div>
        </section>
      )}

      {/* Potential buys to research: the same list the morning email shows (both read this briefing) */}
      {insight?.suggestions && insight.suggestions.length > 0 && (
        <section aria-labelledby="potential-buys" className="mt-8 flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="potential-buys" className="text-base font-semibold text-[var(--foreground)]">
              Potential buys to research
            </h2>
            {latestInsight?.generated_at && (
              <span className="text-xs text-[var(--muted)]">
                From the{" "}
                {new Date(latestInsight.generated_at).toLocaleString("en-GB", {
                  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London",
                })}{" "}
                briefing · same list as your email
              </span>
            )}
          </div>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <ol className="flex flex-col gap-5">
              {insight.suggestions.map((s, i) => (
                <BriefingItem
                  key={i}
                  index={i + 1}
                  ticker={s.exampleTicker}
                  name={s.exampleName ?? s.title}
                  subtitle={s.exampleName ? s.title : null}
                  marketTicker={s.exampleTicker}
                  body={s.reason}
                  outlook={s.outlook}
                />
              ))}
            </ol>
            <p className="mt-5 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]">
              Ideas to research, not personal recommendations. Check each fund&apos;s factsheet, costs and whether it
              suits your situation before investing.
            </p>
            <SuggestionDisclaimer />
          </div>
        </section>
      )}

      {/* AI Insight */}
      {insight && (
        <div className="mt-8 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--foreground)]">Today&apos;s briefing</h2>
            {latestInsight?.generated_at && (
              <span className="text-xs text-[var(--muted)]">
                {new Date(latestInsight.generated_at).toLocaleString("en-GB", {
                  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London",
                })}
              </span>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">Market context</p>
              <p className="text-sm leading-relaxed text-[var(--foreground)]">{insight.marketContext}</p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">Assessment</p>
              <p className="text-sm leading-relaxed text-[var(--foreground)]">{insight.assessment}</p>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">Today&apos;s suggestion</p>
            <p className="text-sm leading-relaxed text-[var(--foreground)]">{insight.recommendation}</p>
            <p className="mt-3 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]">
              <span className="font-medium text-[var(--foreground)]">Risk note:</span> {insight.riskNote}
            </p>
            <SuggestionDisclaimer />
          </div>

        </div>
      )}

      {/* Recent news */}
      {newsByTicker.size > 0 && (
        <div className="mt-8">
          <h2 className="mb-4 text-base font-semibold text-[var(--foreground)]">Recent news</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {[...newsByTicker.entries()].map(([ticker, items]) => (
              <div key={ticker} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">{displayTicker(ticker)}</p>
                <div className="flex flex-col gap-3">
                  {items?.map((item, i) => (
                    <a
                      key={i}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-sm leading-snug text-[var(--foreground)] hover:text-[var(--accent)]"
                    >
                      {item.headline}
                      <span className="block text-xs text-[var(--muted)]">
                        {item.source} · {new Date(item.published_at).toLocaleDateString("en-GB")}
                      </span>
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
