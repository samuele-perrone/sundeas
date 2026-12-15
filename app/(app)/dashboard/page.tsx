import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import SuggestionDisclaimer from "@/app/components/SuggestionDisclaimer";

export const metadata = { title: "Dashboard — Sundeas AI" };

interface HoldingSignal {
  ticker: string;
  verdict: "BUY" | "SELL" | "HOLD";
  rationale: string;
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [{ data: portfolios }, { data: progress }] = await Promise.all([
    supabase.from("portfolios").select("id, name").eq("user_id", user!.id),
    supabase.from("user_module_progress").select("module_id").eq("user_id", user!.id),
  ]);

  const portfolioIds = (portfolios ?? []).map((p) => p.id);

  const { data: latestInsight } = portfolioIds.length
    ? await supabase
        .from("insights")
        .select("market_context, generated_at")
        .in("portfolio_id", portfolioIds)
        .order("generated_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    : { data: null };

  const insight = latestInsight?.market_context as {
    recommendation: string;
    riskNote: string;
    holdingSignals?: HoldingSignal[];
  } | null;

  const signalCounts = (insight?.holdingSignals ?? []).reduce(
    (acc, s) => ({ ...acc, [s.verdict]: (acc[s.verdict] ?? 0) + 1 }),
    {} as Record<string, number>
  );

  const name = user!.user_metadata?.full_name?.split(" ")[0] ?? "there";
  const hasPortfolio = (portfolios?.length ?? 0) > 0;

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-10">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-[var(--foreground)]">
          Hey {name} 👋
        </h1>
        <p className="mt-1 text-[var(--muted)]">Here&apos;s your Sundeas AI overview.</p>
      </div>

      {/* Today's suggestion — logged in, right at the top */}
      {insight && (
        <div className="mb-8 rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 p-6">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
            Today&apos;s suggestion
          </p>
          <p className="text-sm leading-relaxed text-[var(--foreground)]">{insight.recommendation}</p>
          <p className="mt-2 text-xs text-[var(--muted)]">
            <span className="font-medium text-[var(--foreground)]">Risk note:</span> {insight.riskNote}
          </p>
          <SuggestionDisclaimer />
          <Link
            href="/portfolio"
            className="mt-3 inline-block text-sm font-medium text-[var(--accent)] hover:underline"
          >
            See full briefing →
          </Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Portfolio card */}
        <Link
          href={hasPortfolio ? "/portfolio" : "/settings"}
          className="group flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 transition-shadow hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-2xl">📊</span>
            <span className="text-xs font-medium text-[var(--accent)]">
              {hasPortfolio ? "Set up" : "Not set up"}
            </span>
          </div>
          <div>
            <h2 className="font-semibold text-[var(--foreground)]">Portfolio</h2>
            <p className="mt-0.5 text-sm text-[var(--muted)]">
              {hasPortfolio
                ? "Tap to view your holdings and briefing"
                : "Connect Trading 212 or add holdings by hand"}
            </p>
          </div>
          <span className="text-sm font-medium text-[var(--accent)] group-hover:underline">
            {hasPortfolio ? "View portfolio →" : "Set up now →"}
          </span>
        </Link>

        {/* Learn card */}
        <Link
          href="/learn"
          className="group flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 transition-shadow hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-2xl">📚</span>
            <span className="text-xs font-medium text-[var(--muted)]">
              {progress?.length ?? 0} completed
            </span>
          </div>
          <div>
            <h2 className="font-semibold text-[var(--foreground)]">Learn</h2>
            <p className="mt-0.5 text-sm text-[var(--muted)]">
              Plain-English guides on ETFs, ISAs, diversification, and more.
            </p>
          </div>
          <span className="text-sm font-medium text-[var(--accent)] group-hover:underline">
            Start learning →
          </span>
        </Link>

        {/* Signals card */}
        <Link
          href={hasPortfolio ? "/portfolio" : "/settings"}
          className="group flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 transition-shadow hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-2xl">✨</span>
            {insight ? (
              <span className="text-xs font-medium text-[var(--muted)]">
                {Object.entries(signalCounts).map(([v, c]) => `${c} ${v}`).join(" · ") || "No signals"}
              </span>
            ) : (
              <span className="text-xs font-medium text-[var(--muted)]">Pending</span>
            )}
          </div>
          <div>
            <h2 className="font-semibold text-[var(--foreground)]">AI signals</h2>
            <p className="mt-0.5 text-sm text-[var(--muted)]">
              Per-holding BUY/SELL/HOLD signals based on real news and price trend.
            </p>
          </div>
          <span className="text-sm font-medium text-[var(--accent)] group-hover:underline">
            {hasPortfolio ? "View signals →" : "Set up a portfolio →"}
          </span>
        </Link>
      </div>

      {!hasPortfolio && (
        <div className="mt-8 rounded-2xl border border-[var(--accent)]/20 bg-[var(--accent)]/5 p-6">
          <h3 className="font-semibold text-[var(--foreground)]">Get started in 2 minutes</h3>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Connect your Trading 212 account with a read-only API key, or add what you own by hand —
            either way, Sundeas AI will show you holdings, allocation, and daily signals in one place.
          </p>
          <Link
            href="/settings"
            className="mt-4 inline-block rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            Go to Settings →
          </Link>
        </div>
      )}
    </div>
  );
}
