import { Fragment } from "react";
import type { IdeaOutlook } from "@/lib/insights";

function pct(v: number | null) {
  if (v == null) return null;
  return `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`;
}

/**
 * Outlook under a "potential buy", laid out exactly like the morning email:
 * why it could rise, what could hold it back, then "News tone · 7 days · 30 days".
 * The website adds the source links (the email doesn't carry them).
 */
export default function IdeaOutlookPanel({ outlook }: { outlook: IdeaOutlook }) {
  const d7 = pct(outlook.trend7d);
  const d30 = pct(outlook.trend30d);
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      <p className="text-sm leading-relaxed text-[var(--foreground)]">
        <strong className="font-semibold">Why it could rise:</strong> {outlook.upside}
      </p>
      <p className="text-sm leading-relaxed text-[var(--foreground)]">
        <strong className="font-semibold">What could hold it back:</strong> {outlook.risks}
      </p>
      <p className="text-xs text-[var(--muted)]">
        News tone: {outlook.tone}
        {d7 && ` · 7 days ${d7}`}
        {d30 && ` · 30 days ${d30}`}
      </p>
      {outlook.news.length > 0 && (
        <p className="text-xs text-[var(--muted)]">
          Sources:{" "}
          {outlook.news.map((n, i) => (
            <Fragment key={n.url}>
              {i > 0 && " · "}
              <a
                href={n.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[var(--border)] underline-offset-2 hover:text-[var(--accent)]"
              >
                {n.headline}
              </a>
            </Fragment>
          ))}
        </p>
      )}
    </div>
  );
}
