import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeDeep } from "@/lib/emails/escape";
import { LSE, marketStatus, US } from "@/lib/market-hours";
import { lastMove, type Move } from "@/lib/market-stats";
import { sendTelegram } from "@/lib/telegram";
import type { Account } from "@/lib/t212-history";
import { rankDips, type RankedDip } from "./dip-list";
import type { DipScanRow } from "./dip-scan";
import { loadMine } from "./telegram-account";
import { FOOTER } from "./telegram-command";
import { plain, remember } from "./telegram-memory";
import { gbp, pct, signed, type Snapshot } from "./telegram-portfolio";

/** The short end-of-day Telegram message (21:15 on weekdays, after the US close), and parts shared with the review. */

const MARKETS: Record<string, string> = { "^FTSE": "FTSE 100 (UK)", "^GSPC": "S&P 500 (US)" };

export const shortDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Gain since the saved 07:00 value: today's later in the day, an earlier day's in the morning. */
export function changeLine(kind: "morning" | "evening", a: Account, snapshots: Snapshot[], today: string): string | null {
  const base = snapshots
    .filter((s) => (kind === "evening" ? s.taken_on <= today : s.taken_on < today))
    .sort((x, y) => y.taken_on.localeCompare(x.taken_on))[0];
  if (!base) return null;
  const yesterday = new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10);
  const label = base.taken_on === today ? "Today" : base.taken_on === yesterday ? "Since yesterday" : `Since ${shortDate(base.taken_on)}`;
  // Compare gains, not values: paying money in isn't progress.
  const change = a.gain - (Number(base.total_value) - Number(base.net_deposits));
  return `${label}: <b>${signed(change)}${pct(Number(base.total_value) > 0 ? (change / Number(base.total_value)) * 100 : null)}</b>`;
}

/** "+0.6% today", "−0.4% so far today" or, when the market hasn't traded today, "−0.4% on Tue 29 Dec". */
export function moveText(symbol: string | null, moves: Record<string, Move | null>, now: Date): string {
  const m = symbol ? moves[symbol] : null;
  if (!m) return "change not available";
  const open = marketStatus(/\.L$|^\^FTSE$/.test(symbol!) ? LSE : US, now).open;
  const when = m.date !== now.toISOString().slice(0, 10) ? `on ${shortDate(m.date)}` : open ? "so far today" : "today";
  return `${m.pct < 0 ? "−" : "+"}${Math.abs(m.pct).toFixed(1)}% ${when}`;
}

export function summaryMessage(d: { account: Account; snapshots: Snapshot[]; moves: Record<string, Move | null>; dips: RankedDip[] }, now: Date): string {
  const today = now.toISOString().slice(0, 10);
  const names = (overall: string) => d.dips.filter((x) => x.overall === overall).map((x) => x.row.ticker).join(", ") || "none";
  const change = changeLine("evening", d.account, d.snapshots, today);
  return [
    `<b>End of the day</b> · ${shortDate(today)}`,
    "",
    `Your account: <b>${gbp(d.account.totalValue)}</b>`,
    ...(change ? [change] : []),
    `Overall: ${signed(d.account.gain)}${pct(d.account.gainPct)}`,
    "",
    "<b>Share price moves</b>",
    ...d.account.holdings.map((h) => `${escapeDeep(h.ticker)}: ${moveText(h.symbol, d.moves, now)}`),
    ...Object.entries(MARKETS).map(([symbol, name]) => `${escapeDeep(name)}: ${moveText(symbol, d.moves, now)}`),
    ...(d.dips.length ? ["", `<b>Dip finder</b> (${d.dips.length} dips)`, `Both signals looking better: ${names("both-buy")}`, `Both looking worse: ${names("both-sell")}`] : []),
    "",
    FOOTER,
  ].join("\n");
}

/** The latest scan's dips, best signals first. */
export async function latestDips(admin: SupabaseClient): Promise<RankedDip[]> {
  const { data: last } = await admin.from("dip_scans").select("scanned_on").order("scanned_on", { ascending: false }).limit(1).maybeSingle();
  const { data: rows } = last ? await admin.from("dip_scans").select("data").eq("scanned_on", last.scanned_on) : { data: null };
  return rankDips((rows ?? []).map((r) => r.data as DipScanRow));
}

/** Null when there's nothing to say: no account, or no market traded today. */
export async function buildSummary(admin: SupabaseClient): Promise<string | null> {
  const now = new Date();
  const mine = await loadMine(admin);
  if (!mine) return null;
  const symbols = [...new Set([...mine.account.holdings.flatMap((h) => (h.symbol ? [h.symbol] : [])), ...Object.keys(MARKETS)])];
  const moves = Object.fromEntries(await Promise.all(symbols.map(async (s) => [s, await lastMove(s).catch(() => null)] as const)));
  const known = Object.values(moves).filter((m) => m != null);
  if (known.length && !known.some((m) => m.date === now.toISOString().slice(0, 10))) return null; // bank holiday
  return summaryMessage({ ...mine, moves, dips: await latestDips(admin) }, now);
}

export async function sendSummary(admin: SupabaseClient): Promise<boolean> {
  const html = await buildSummary(admin);
  if (!html) return false;
  await remember(admin, await sendTelegram(html), "bot", plain(html)); // so follow-up questions make sense
  return true;
}
