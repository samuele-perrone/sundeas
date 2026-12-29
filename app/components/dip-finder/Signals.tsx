import { combine, SIGNAL_LABEL, TREND_TEST_NOTE, type Overall, type Signal } from "@/lib/research/signals";

const PILL: Record<Signal, string> = {
  buy: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300",
  sell: "bg-red-100 text-red-800 dark:bg-red-400/15 dark:text-red-300",
  neutral: "bg-slate-100 text-slate-700 dark:bg-slate-400/15 dark:text-slate-300",
};
const ARROW: Record<Signal, string> = { buy: "▲", sell: "▼", neutral: "●" };

export const OVERALL_STYLE: Record<Overall, string> = {
  "both-buy": "border-emerald-500/40 bg-emerald-50 text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-200",
  "both-sell": "border-red-500/40 bg-red-50 text-red-900 dark:bg-red-400/10 dark:text-red-200",
  mixed: "border-amber-500/40 bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200",
  pending: "border-[var(--border)] bg-[var(--background)] text-[var(--muted)]",
};

/** One labelled signal pill, e.g. "News ▲ Looking better". */
export function SignalPill({ label, signal }: { label: string; signal: Signal | null }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
        signal ? PILL[signal] : "bg-[var(--background)] text-[var(--muted)]"
      }`}
    >
      <span className="font-medium opacity-80">{label}</span>
      {signal ? (
        <>
          <span aria-hidden="true">{ARROW[signal]}</span>
          {SIGNAL_LABEL[signal]}
        </>
      ) : (
        "…"
      )}
    </span>
  );
}

/** The two signals side by side, large, with reasons and the combined answer. */
export function SignalsPanel({
  news,
  newsReason,
  trend,
  trendReason,
}: {
  news: Signal | null;
  newsReason: string | null;
  trend: Signal;
  trendReason: string;
}) {
  const c = combine(news, trend);
  return (
    <div className="flex flex-col gap-3">
      <p className={`rounded-xl border px-4 py-3 text-lg font-bold ${OVERALL_STYLE[c.overall]}`}>{c.label}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          { title: "1. News", hint: "what the latest headlines mean for the price", s: news, reason: newsReason },
          { title: "2. Price trend", hint: "what the price has been doing this week", s: trend, reason: trendReason },
        ].map((x) => (
          <div key={x.title} className="rounded-xl border border-[var(--border)] p-3">
            <p className="text-xs text-[var(--muted)]">
              <strong className="text-[var(--foreground)]">{x.title}</strong>: {x.hint}
            </p>
            <p className={`mt-1.5 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-base font-bold ${x.s ? PILL[x.s] : ""}`}>
              {x.s ? (
                <>
                  <span aria-hidden="true">{ARROW[x.s]}</span>
                  {SIGNAL_LABEL[x.s]}
                </>
              ) : (
                "Not checked yet"
              )}
            </p>
            {x.reason && <p className="mt-1.5 text-sm leading-relaxed text-[var(--foreground)]">{x.reason}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The short "how to read this" rule, shown above the list and the check. */
export function SignalsLegend() {
  return (
    <p className="text-xs leading-relaxed text-[var(--muted)]">
      Each company gets two signals: <strong className="text-[var(--foreground)]">News</strong> and{" "}
      <strong className="text-[var(--foreground)]">Price trend</strong>.{" "}
      <span className="text-emerald-700 dark:text-emerald-400">Both looking better</span> = worth a closer look ·{" "}
      <span className="text-amber-700 dark:text-amber-400">mixed</span> = wait ·{" "}
      <span className="text-red-700 dark:text-red-400">both looking worse</span> = be careful. {TREND_TEST_NOTE}
    </p>
  );
}
