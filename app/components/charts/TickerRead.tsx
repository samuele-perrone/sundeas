import SuggestionDisclaimer from "@/app/components/SuggestionDisclaimer";
import type { CheckStatus, DipVerdict } from "@/lib/research/dip";
import { getTickerRead } from "@/lib/research/read";
import { SignalsLegend, SignalsPanel } from "@/app/components/dip-finder/Signals";
import type { Signal } from "@/lib/research/signals";

const VERDICT: Record<DipVerdict, { box: string; title: string }> = {
  confirmed: { box: "border-emerald-500/40 bg-emerald-50 dark:bg-emerald-400/10", title: "text-emerald-800 dark:text-emerald-300" },
  wait: { box: "border-amber-500/40 bg-amber-50 dark:bg-amber-400/10", title: "text-amber-800 dark:text-amber-300" },
  avoid: { box: "border-red-500/40 bg-red-50 dark:bg-red-400/10", title: "text-red-800 dark:text-red-300" },
  "not-a-dip": { box: "border-[var(--border)] bg-[var(--background)]", title: "text-[var(--foreground)]" },
};

const MARK: Record<CheckStatus, { sign: string; className: string; label: string }> = {
  pass: { sign: "✓", className: "bg-emerald-600 text-white", label: "Yes" },
  fail: { sign: "✕", className: "bg-red-600 text-white", label: "No" },
  warn: { sign: "~", className: "bg-amber-500 text-white", label: "Partly" },
  unknown: { sign: "?", className: "bg-[var(--muted)] text-white", label: "Unknown" },
};

const IMPACT: Record<string, string> = {
  positive: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300",
  negative: "bg-red-100 text-red-800 dark:bg-red-400/15 dark:text-red-300",
  mixed: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
};

/** "Is this dip worth buying?" — streams in under a Suspense boundary while the rest of the page shows. */
export default async function TickerRead({
  display,
  av,
  raw,
  newsHint = null,
}: {
  display: string;
  av: string;
  raw: string;
  newsHint?: { signal: Signal; reason: string } | null;
}) {
  const read = await getTickerRead(display, av, raw, newsHint);
  if (!read) {
    return (
      <section className="mb-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm text-[var(--muted)]">
        Not enough price data for {display} yet to check it.
      </section>
    );
  }
  if ("error" in read) {
    return (
      <section className="mb-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm text-[var(--muted)]">
        Couldn&apos;t check {display} right now: {read.error}
      </section>
    );
  }
  const { dip } = read;
  const v = VERDICT[dip.verdict];

  return (
    <section aria-labelledby="read-title" className="mb-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <h2 id="read-title" className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
        Is {display} worth buying on this dip?
      </h2>

      <div className="mt-3">
        <SignalsPanel
          news={read.signals.news}
          newsReason={newsHint?.reason || read.summary.split(/(?<=[.!?])\s/)[0] || null}
          trend={read.signals.trend}
          trendReason={read.signals.trendReason}
        />
        <div className="mt-2">
          <SignalsLegend />
        </div>
      </div>

      {dip.redFlags.length > 0 && (
        <div className="mt-4 rounded-xl border border-red-500/30 bg-red-50 p-4 dark:bg-red-400/10">
          <p className="text-sm font-bold text-red-800 dark:text-red-300">Red flags</p>
          <ul className="mt-1 list-disc pl-5 text-[15px] leading-relaxed text-[var(--foreground)]">
            {dip.redFlags.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 border-t border-[var(--border)] pt-4">
        <h3 className="text-sm font-bold text-[var(--foreground)]">What the news says</h3>
        <p className="mt-1 text-[15px] leading-relaxed text-[var(--foreground)]">{read.summary}</p>
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-[15px] leading-relaxed text-[var(--foreground)]">
            <strong className="font-bold">Why it could rise:</strong> {read.upside}
          </p>
          <p className="text-[15px] leading-relaxed text-[var(--foreground)]">
            <strong className="font-bold">What could keep it falling:</strong> {read.risks}
          </p>
          <p className="text-[15px] leading-relaxed text-[var(--foreground)]">
            <strong className="font-bold">What to watch for:</strong> {read.watch}
          </p>
        </div>
      </div>

      {read.drivers.length > 0 && (
        <div className="mt-5 border-t border-[var(--border)] pt-4">
          <h3 className="mb-2 text-sm font-bold text-[var(--foreground)]">The stories behind it</h3>
          <ol className="flex flex-col gap-3">
            {read.drivers.map((d, i) => (
              <li key={d.url} className={i > 0 ? "border-t border-[var(--border)] pt-3" : ""}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${IMPACT[d.impact]}`}>{d.impact}</span>
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[15px] font-semibold text-[var(--foreground)] hover:text-[var(--accent)]"
                  >
                    {d.headline}
                  </a>
                </div>
                <p className="mt-1 text-[15px] leading-relaxed text-[var(--muted)]">{d.why}</p>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  {d.source} · {new Date(d.publishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}

      <details className="mt-5 border-t border-[var(--border)] pt-4">
        <summary className="cursor-pointer text-sm font-bold text-[var(--foreground)]">The full checklist (price drop, growth, analysts)</summary>
        <div className="mt-3">
      <div className={`rounded-xl border p-4 ${v.box}`}>
        <p className={`text-xl font-bold ${v.title}`}>{dip.title}</p>
        <p className="mt-1 text-[15px] leading-relaxed text-[var(--foreground)]">{dip.explanation}</p>
      </div>

      <ul className="mt-4 flex flex-col gap-3">
        {dip.checks.map((c) => (
          <li key={c.id} className="flex gap-3">
            <span
              aria-label={MARK[c.status].label}
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold ${MARK[c.status].className}`}
            >
              {MARK[c.status].sign}
            </span>
            <div>
              <p className="text-[15px] font-semibold text-[var(--foreground)]">{c.question}</p>
              <p className="text-[15px] leading-relaxed text-[var(--muted)]">{c.answer}</p>
            </div>
          </li>
        ))}
      </ul>

        </div>
      </details>

      <p className="mt-4 text-xs text-[var(--muted)]">
        Based on {read.newsCount} news items and data as of{" "}
        {new Date(read.generatedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}. A
        confirmed dip improves the odds but never guarantees a rise.
      </p>
      <SuggestionDisclaimer />
    </section>
  );
}

export function TickerReadSkeleton({ display }: { display: string }) {
  return (
    <section className="mb-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5" aria-busy="true">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">Is {display} worth buying on this dip?</p>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Checking the price, today&apos;s news, analysts and the business for {display}… The first check of the day
        takes about half a minute; after that it&apos;s instant.
      </p>
    </section>
  );
}
