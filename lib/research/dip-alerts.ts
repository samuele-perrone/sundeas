import { escapeDeep } from "@/lib/emails/escape";
import type { RankedDip } from "./dip-list";
import type { DipScanRow } from "./dip-scan";
import { SIGNAL_LABEL, trendSignal, type Overall } from "./signals";

/** Pure logic for the 4-hourly Telegram check (`dip-watch.ts` does the fetching and sending). */

export interface AlertState {
  ticker: string;
  overall: Overall | "none"; // none = not a dip at the last check
  alerted: string | null;
  alerted_at: string | null;
}

const REPEAT_AFTER_MS = 3 * 864e5;
const isStrong = (o: Overall) => o === "both-buy" || o === "both-sell";

/**
 * Companies that have just become a strong Buy or strong Sell (both signals agree). A verdict that
 * drops out and comes back isn't repeated for 3 days, unless the opposite one was sent in between.
 */
export function strongChanges(dips: RankedDip[], state: AlertState[], now: Date): RankedDip[] {
  const before = new Map(state.map((s) => [s.ticker, s]));
  return dips.filter((d) => {
    if (!isStrong(d.overall)) return false;
    const s = before.get(d.row.ticker);
    if (!s) return true;
    if (s.overall === d.overall) return false;
    const recent = s.alerted_at != null && now.getTime() - new Date(s.alerted_at).getTime() < REPEAT_AFTER_MS;
    return !(recent && s.alerted === d.overall);
  });
}

/** A scan row brought up to date with a live quote. The week's move is carried on from the last known price. */
export function withQuote(row: DipScanRow, quote: { price: number; dayChangePct: number | null }): DipScanRow {
  const return5d = row.return5d == null ? null : ((1 + row.return5d / 100) * (quote.price / row.price) - 1) * 100;
  const high52w = Math.max(row.high52w, quote.price);
  const low52w = row.low52w == null ? undefined : Math.min(row.low52w, quote.price);
  const t = trendSignal({ price: quote.price, low: low52w ?? 0, dayChangePct: quote.dayChangePct, return5d });
  return {
    ...row,
    price: quote.price,
    dayChangePct: quote.dayChangePct,
    return5d,
    high52w,
    low52w,
    drawdownPct: ((high52w - quote.price) / high52w) * 100,
    trend: t.signal,
    trendReason: t.reason,
  };
}

const FOOTER = "This is not financial advice. Past performance is not a guarantee of future results.";

function block(d: RankedDip, appUrl: string): string {
  const r = escapeDeep(d.row);
  return [
    `${d.overall === "both-buy" ? "🟢" : "🔴"} <b>${r.name} (${r.ticker})</b>: ${d.label}`,
    `$${r.price.toFixed(2)}, ${r.drawdownPct.toFixed(0)}% below its 1-year high`,
    `News: ${d.news ? SIGNAL_LABEL[d.news] : "Not checked"}${r.newsReason ? `. ${r.newsReason}` : ""}`,
    `Price: ${SIGNAL_LABEL[d.trend]}${r.trendReason ? `. ${r.trendReason}` : ""}`,
    `<a href="${appUrl}/dip-finder?t=${encodeURIComponent(d.row.ticker)}">See the full check</a>`,
  ].join("\n");
}

/** Telegram allows 4096 characters a message, so long lists are split between companies. */
export function alertMessages(changes: RankedDip[], appUrl: string, title: string): string[] {
  const messages: string[] = [];
  let current = `<b>${title}</b>`;
  for (const b of changes.map((d) => block(d, appUrl))) {
    if (current.length + b.length > 3700) {
      messages.push(current);
      current = `<b>${title} (continued)</b>`;
    }
    current += `\n\n${b}`;
  }
  messages.push(`${current}\n\n<i>${FOOTER}</i>`);
  return messages;
}
