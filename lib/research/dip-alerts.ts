import { escapeDeep } from "@/lib/emails/escape";
import type { DipScanRow } from "./dip-scan";
import { trendSignal } from "./signals";
import { HOLD_DAYS, isBuy, newsLine, RULE_NOTE, trendLine } from "./telegram-verdict";

/** Pure logic for the 4-hourly Telegram check (`dip-watch.ts` does the fetching and sending). */

export interface AlertState {
  ticker: string;
  overall: string; // "rule-buy" = passed the BUY rule at the last check (older rows hold the previous rule's values)
  alerted: string | null;
  alerted_at: string | null;
  streak: number; // checks in a row, each with a new price, that gave this verdict
}

const REPEAT_AFTER_MS = HOLD_DAYS * 864e5;
export const ruleState = (row: DipScanRow) => (isBuy(row) ? "rule-buy" : "none");

export const CONFIRMATIONS = 2;

/** How many checks in a row have agreed. A check without a new price (market closed) confirms nothing. */
export function nextStreak(prev: AlertState | undefined, overall: AlertState["overall"], priceMoved: boolean): number {
  if (!prev || prev.overall !== overall) return 1;
  return prev.streak + (priceMoved ? 1 : 0);
}

/**
 * Companies that have just passed the BUY rule for the second check in a row: at most one message per company per
 * holding period. `moved`: tickers whose price changed since the last check.
 */
export function newBuys(rows: DipScanRow[], state: AlertState[], moved: Set<string>, now: Date): DipScanRow[] {
  const before = new Map(state.map((s) => [s.ticker, s]));
  return rows.filter((r) => {
    if (!isBuy(r)) return false;
    const s = before.get(r.ticker);
    if (!s || !moved.has(r.ticker) || nextStreak(s, "rule-buy", true) !== CONFIRMATIONS) return false;
    return !(s.alerted === "rule-buy" && s.alerted_at != null && now.getTime() - new Date(s.alerted_at).getTime() < REPEAT_AFTER_MS);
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

function block(row: DipScanRow, appUrl: string): string {
  const r = escapeDeep(row);
  return [
    `🟢 <b>BUY ${r.ticker}</b> ${r.name}, $${r.price.toFixed(2)}`,
    trendLine(r.price, r.longTerm),
    newsLine(r.newsSignal, r.newsReason),
    `<a href="${appUrl}/dip-finder?t=${encodeURIComponent(row.ticker)}">See the full check</a>`,
  ].join("\n");
}

/** Telegram allows 4096 characters a message, so long lists are split between companies. */
export function alertMessages(changes: DipScanRow[], appUrl: string, title: string): string[] {
  const messages: string[] = [];
  let current = `<b>${title}</b>`;
  for (const b of changes.map((d) => block(d, appUrl))) {
    if (current.length + b.length > 3700) {
      messages.push(current);
      current = `<b>${title} (continued)</b>`;
    }
    current += `\n\n${b}`;
  }
  messages.push(`${current}\n\n<i>${RULE_NOTE} ${FOOTER}</i>`);
  return messages;
}
