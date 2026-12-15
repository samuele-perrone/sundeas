import { exchangeFor, marketStatus } from "@/lib/market-hours";

/** "● London Stock Exchange · Open now · closes 16:30" (UK time). Renders nothing for unknown exchanges. */
export default function MarketHours({ ticker, className = "" }: { ticker: string; className?: string }) {
  const ex = exchangeFor(ticker);
  if (!ex) return null;
  const s = marketStatus(ex);
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs text-[var(--muted)] ${className}`}>
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${s.open ? "bg-emerald-500" : "bg-[var(--muted)]/60"}`}
      />
      <span>
        {s.exchange} · <span className={s.open ? "font-medium text-emerald-700 dark:text-emerald-400" : ""}>{s.open ? "Open now" : "Closed"}</span> · {s.next}
      </span>
    </span>
  );
}
