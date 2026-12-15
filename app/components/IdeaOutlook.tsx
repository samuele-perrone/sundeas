import type { IdeaOutlook } from "@/lib/insights";

const TONE: Record<IdeaOutlook["tone"], { label: string; className: string }> = {
  positive: { label: "Positive", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300" },
  mixed: { label: "Mixed", className: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300" },
  negative: { label: "Negative", className: "bg-red-100 text-red-800 dark:bg-red-400/15 dark:text-red-300" },
};

function pct(v: number | null) {
  if (v == null) return "n/a";
  return `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`;
}

function pctClass(v: number | null) {
  if (v == null) return "text-[var(--muted)]";
  return v >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400";
}

/** Outlook under an "idea to research": news tone, real price trend, both sides of the case, sources. */
export default function IdeaOutlookPanel({ outlook }: { outlook: IdeaOutlook }) {
  const tone = TONE[outlook.tone] ?? TONE.mixed;
  return (
    <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className={`rounded-md px-2 py-0.5 font-semibold ${tone.className}`}>News tone: {tone.label}</span>
        <span className="text-[var(--muted)]">
          Price: 7 days <span className={`font-medium ${pctClass(outlook.trend7d)}`}>{pct(outlook.trend7d)}</span>
          {" · "}30 days <span className={`font-medium ${pctClass(outlook.trend30d)}`}>{pct(outlook.trend30d)}</span>
        </span>
      </div>
      <p className="text-sm leading-relaxed text-[var(--foreground)]">
        <span className="font-semibold">Why it could rise: </span>
        {outlook.upside}
      </p>
      <p className="text-sm leading-relaxed text-[var(--foreground)]">
        <span className="font-semibold">What could hold it back: </span>
        {outlook.risks}
      </p>
      {outlook.news.length > 0 && (
        <ul className="flex flex-col gap-1.5 border-t border-[var(--border)] pt-2.5">
          {outlook.news.map((n) => (
            <li key={n.url}>
              <a
                href={n.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm leading-snug text-[var(--foreground)] hover:text-[var(--accent)]"
              >
                {n.headline}
              </a>
              <span className="block text-xs text-[var(--muted)]">
                {n.source} · {new Date(n.publishedAt).toLocaleDateString("en-GB")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
