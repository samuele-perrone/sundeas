import type { Account } from "@/lib/t212-history";
import { escapeDeep } from "@/lib/emails/escape";
import { FOOTER } from "./telegram-command";

/** Telegram messages about the user's own account (no AI), and the same facts as text for the AI. */

export interface Snapshot { taken_on: string; total_value: number; net_deposits: number }

export const gbp = (n: number) => `£${Math.abs(n).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const signed = (n: number) => `${n < 0 ? "−" : "+"}${gbp(n)}`;
export const pct = (n: number | null) => (n == null ? "" : ` (${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(1)}%)`);
const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });

export function progressLines(a: Account, snapshots: Snapshot[]): string[] {
  const now = a.gain;
  return [7, 30, 90].flatMap((days) => {
    const cutoff = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
    const past = snapshots.filter((s) => s.taken_on <= cutoff).sort((x, y) => y.taken_on.localeCompare(x.taken_on))[0];
    // Compare gains, not values: paying money in isn't progress.
    return past ? [`Last ${days} days: ${signed(now - (Number(past.total_value) - Number(past.net_deposits)))}`] : [];
  });
}

export function portfolioMessage(a: Account, snapshots: Snapshot[]): string {
  const progress = progressLines(a, snapshots);
  return [
    `<b>Your investments</b>`,
    `Worth now: <b>${gbp(a.totalValue)}</b>, including ${gbp(a.cash)} cash`,
    `Paid in: ${gbp(a.netDeposits)}${a.firstDeposit ? ` since ${date(a.firstDeposit)}` : ""}`,
    `Overall: <b>${signed(a.gain)}${pct(a.gainPct)}</b>`,
    `From shares you've sold: ${signed(a.realised)} · still held: ${signed(a.unrealised)} · dividends: ${gbp(a.dividends)}`,
    "",
    ...escapeDeep(a.holdings).map((h) => `<b>${h.ticker}</b> ${h.name}\n${gbp(h.value)} · ${signed(h.gain)}${pct(h.gainPct)} · held since ${date(h.since)}`),
    "",
    ...(progress.length ? progress : ["Progress over time: I started saving a daily value recently, so 7-day changes appear after a week."]),
    "",
    FOOTER,
  ].join("\n");
}

export function tradesMessage(a: Account): string {
  const closed = a.byTicker.filter((t) => t.sold > 0).slice(0, 15);
  return [
    `<b>Your last ${Math.min(10, a.trades.length)} trades</b> (of ${a.trades.length})`,
    ...escapeDeep(a.trades.slice(0, 10)).map(
      (t) => `${date(t.date)}: ${t.side === "BUY" ? "bought" : "sold"} ${gbp(t.amount)} of <b>${t.ticker}</b>${t.realised != null ? `, result ${signed(t.realised)}` : ""}`
    ),
    "",
    `<b>Results on what you've sold</b> (total ${signed(a.realised)})`,
    ...closed.map((t) => `<b>${t.ticker}</b>: ${signed(t.realised)}`),
    "",
    FOOTER,
  ].join("\n");
}

/** The account as plain data for the AI prompt. */
export function accountFacts(a: Account, snapshots: Snapshot[]): string {
  return [
    `Total value ${gbp(a.totalValue)}, cash ${gbp(a.cash)}, paid in ${gbp(a.netDeposits)}, overall gain ${signed(a.gain)}${pct(a.gainPct)}; realised ${signed(a.realised)}, unrealised ${signed(a.unrealised)}, dividends ${gbp(a.dividends)}.`,
    ...progressLines(a, snapshots),
    "Holdings now:",
    ...a.holdings.map((h) => `- ${h.ticker} (${h.name}): ${gbp(h.value)}, ${((h.value / a.totalValue) * 100).toFixed(1)}% of the account, gain ${signed(h.gain)}${pct(h.gainPct)}, held since ${date(h.since)}, average price paid ${h.boughtAt}, price now ${h.priceNow}`),
    "Latest trades:",
    ...a.trades.slice(0, 25).map((t) => `- ${t.date.slice(0, 16).replace("T", " ")} UTC ${t.side} ${t.ticker} ${gbp(t.amount)} at ${t.price} ${t.currency}${t.realised != null ? `, result ${signed(t.realised)}` : ""}`),
    "All-time per company:",
    ...a.byTicker.map((t) => `- ${t.ticker} (${t.name}): bought ${gbp(t.bought)}, sold ${gbp(t.sold)}, realised ${signed(t.realised)}, ${t.trades} trades, ${date(t.first)} to ${date(t.last)}`),
  ].join("\n");
}
