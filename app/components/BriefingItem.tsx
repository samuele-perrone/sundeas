import IdeaOutlookPanel from "@/app/components/IdeaOutlook";
import MarketHours from "@/app/components/MarketHours";
import SignalBadge from "@/app/components/SignalBadge";
import type { IdeaOutlook } from "@/lib/insights";

/**
 * One numbered entry in the dashboard's "Your holdings" and "Potential buys" lists — the same
 * layout as the morning email (lib/emails/daily-digest.ts → briefingItemHtml):
 *   3. [WSML] iShares MSCI World Small Cap (Acc)   [HOLD]
 *   Global small caps
 *   London Stock Exchange · Closed · opens tomorrow 08:00
 *   <why it's here>
 *   Why it could rise: …
 *   What could hold it back: …
 *   News tone: negative · 7 days −3.4% · 30 days −3.9%
 */
export default function BriefingItem({
  index,
  ticker,
  name,
  subtitle,
  marketTicker,
  verdict,
  body,
  outlook,
}: {
  index: number;
  ticker?: string | null;
  name: string;
  subtitle?: string | null;
  marketTicker?: string | null;
  verdict?: "BUY" | "SELL" | "HOLD";
  body?: string | null;
  outlook?: IdeaOutlook | null;
}) {
  return (
    <li className={index > 1 ? "border-t border-[var(--border)] pt-5" : ""}>
      <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-base font-bold text-[var(--foreground)]">{index}.</span>
        {ticker && (
          <span className="rounded-md bg-[var(--accent)]/10 px-2 py-0.5 text-sm font-bold text-[var(--accent)]">
            {ticker}
          </span>
        )}
        <h3 className="text-base font-bold text-[var(--foreground)]">{name}</h3>
        {verdict && <SignalBadge verdict={verdict} />}
      </div>
      {subtitle && <p className="text-sm text-[var(--muted)]">{subtitle}</p>}
      {marketTicker && <MarketHours ticker={marketTicker} className="mt-0.5 flex" />}
      {body && <p className="mt-2 text-[15px] leading-relaxed text-[var(--muted)]">{body}</p>}
      {outlook && <IdeaOutlookPanel outlook={outlook} />}
    </li>
  );
}
