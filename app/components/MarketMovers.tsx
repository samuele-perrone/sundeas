import Link from "next/link";
import type { MarketMover } from "@/lib/research/market-movers";

const IMPACT: Record<string, string> = {
  positive: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300",
  negative: "bg-red-100 text-red-800 dark:bg-red-400/15 dark:text-red-300",
  mixed: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
};

/**
 * "Market movers": the day's biggest stories across the market, same layout as the email
 * (lib/emails/daily-digest.ts → moversHtml). Company chips link to the Charts dip check when
 * `chartLinks` is on (superadmins, while Charts is being tested).
 */
export default function MarketMovers({ movers, chartLinks }: { movers: MarketMover[]; chartLinks: boolean }) {
  return (
    <ol className="flex flex-col gap-5">
      {movers.map((m, i) => (
        <li key={m.url} className={i > 0 ? "border-t border-[var(--border)] pt-5" : ""}>
          <p className="text-base font-bold text-[var(--foreground)]">
            {i + 1}. {m.title}
          </p>
          <p className="mt-0.5 text-sm text-[var(--muted)]">
            <a href={m.url} target="_blank" rel="noopener noreferrer" className="underline decoration-[var(--border)] underline-offset-2 hover:text-[var(--accent)]">
              {m.headline}
            </a>{" "}
            · {m.source} · {new Date(m.publishedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}
          </p>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--foreground)]">
            <strong className="font-bold">Why it matters:</strong> {m.whyItMatters}
          </p>
          {m.relevantToYou && (
            <p className="mt-1 text-[15px] leading-relaxed text-[var(--foreground)]">
              <strong className="font-bold">Why it matters to you:</strong> {m.relevantToYou}
            </p>
          )}
          {m.companies.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {m.companies.map((c) => {
                const chip = (
                  <>
                    <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${IMPACT[c.impact]}`}>{c.impact}</span>
                    <span className="font-semibold text-[var(--foreground)]">{c.ticker ?? c.name}</span>
                    {c.ticker && <span className="text-[var(--muted)]">{c.name}</span>}
                  </>
                );
                return chartLinks && c.ticker ? (
                  <Link
                    key={c.name}
                    href={`/dip-finder?t=${encodeURIComponent(c.ticker)}`}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] px-2 text-sm hover:border-[var(--accent)]"
                    title={`Check ${c.name} in the Dip finder`}
                  >
                    {chip}
                    <span aria-hidden="true" className="text-[var(--accent)]">→</span>
                  </Link>
                ) : (
                  <span key={c.name} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] px-2 text-sm">
                    {chip}
                  </span>
                );
              })}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
