import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeDeep, safeUrl } from "@/lib/emails/escape";
import { lastMove, type Move } from "@/lib/market-stats";
import { sendTelegram } from "@/lib/telegram";
import type { Account } from "@/lib/t212-history";
import { rankDips, type RankedDip } from "./dip-list";
import type { DipScanRow } from "./dip-scan";
import type { MarketMover } from "./market-movers";
import { loadMine } from "./telegram-account";
import { FOOTER } from "./telegram-command";
import { plain, remember } from "./telegram-memory";
import { gbp, pct, signed, type Snapshot } from "./telegram-portfolio";

/**
 * The two fixed Telegram messages: "morning" (right after the 07:00 email) and "evening" (21:15 on
 * weekdays, after the US close). Account and market data only, no AI call of its own.
 */

export type SummaryKind = "morning" | "evening";

const MARKETS: Record<string, string> = { "^FTSE": "FTSE 100 (UK)", "^GSPC": "S&P 500 (US)" };

export interface SummaryData {
  account: Account;
  snapshots: Snapshot[];
  moves: Record<string, Move | null>; // by Yahoo symbol
  dips: RankedDip[];
  movers: MarketMover[];
  emailed: boolean;
}

const shortDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Gain since the saved morning value: today's for the evening message, an earlier day's for the morning one. */
export function changeLine(kind: SummaryKind, a: Account, snapshots: Snapshot[], today: string): string | null {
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

export function summaryMessage(kind: SummaryKind, d: SummaryData, today: string): string {
  const move = (symbol: string | null) => {
    const m = symbol ? d.moves[symbol] : null;
    if (!m) return "no price change available";
    // A market that was closed shows its last trading day, so an old move never looks like today's.
    return `${m.pct < 0 ? "−" : "+"}${Math.abs(m.pct).toFixed(1)}%${kind === "evening" && m.date === today ? "" : ` on ${shortDate(m.date)}`}`;
  };
  const names = (overall: string) => d.dips.filter((x) => x.overall === overall).map((x) => x.row.ticker).join(", ");
  const [better, worse] = [names("both-buy"), names("both-sell")];
  const change = changeLine(kind, d.account, d.snapshots, today);
  const movers = kind === "morning" ? escapeDeep(d.movers.slice(0, 3)) : [];

  return [
    `<b>${kind === "morning" ? "Good morning" : "End of the day"}</b> · ${shortDate(today)}`,
    "",
    `Your account: <b>${gbp(d.account.totalValue)}</b>`,
    ...(change ? [change] : []),
    `Overall: ${signed(d.account.gain)}${pct(d.account.gainPct)}`,
    "",
    "<b>Share price moves</b>",
    ...d.account.holdings.map((h) => `${escapeDeep(h.ticker)}: ${move(h.symbol)}`),
    ...Object.entries(MARKETS).map(([symbol, name]) => `${escapeDeep(name)}: ${move(symbol)}`),
    ...(movers.length ? ["", "<b>Top stories</b>", ...movers.map((m) => `• <a href="${safeUrl(m.url)}">${m.title}</a>`)] : []),
    ...(d.dips.length ? ["", `<b>Dip finder</b> (${d.dips.length} dips)`, `Both signals looking better: ${better || "none"}`, `Both looking worse: ${worse || "none"}`] : []),
    ...(kind === "morning" && d.emailed ? ["", "The full briefing is in your email."] : []),
    "",
    FOOTER,
  ].join("\n");
}

/** Builds the message. Null when there's nothing to say: no account, or an evening when no market traded. */
export async function buildSummary(admin: SupabaseClient, kind: SummaryKind, emailed = false): Promise<string | null> {
  const today = new Date().toISOString().slice(0, 10);
  const mine = await loadMine(admin);
  if (!mine) return null;
  const symbols = [...new Set([...mine.account.holdings.flatMap((h) => (h.symbol ? [h.symbol] : [])), ...Object.keys(MARKETS)])];
  const [moves, { data: last }] = await Promise.all([
    Promise.all(symbols.map(async (s) => [s, await lastMove(s).catch(() => null)] as const)).then((m) => Object.fromEntries(m)),
    admin.from("dip_scans").select("scanned_on").order("scanned_on", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const known = Object.values(moves).filter((m) => m != null);
  if (kind === "evening" && known.length && !known.some((m) => m.date === today)) return null; // bank holiday
  const { data: rows } = last ? await admin.from("dip_scans").select("data").eq("scanned_on", last.scanned_on) : { data: null };
  return summaryMessage(kind, { ...mine, moves, dips: rankDips((rows ?? []).map((r) => r.data as DipScanRow)), emailed }, today);
}

export async function sendSummary(admin: SupabaseClient, kind: SummaryKind, emailed = false): Promise<boolean> {
  const html = await buildSummary(admin, kind, emailed);
  if (!html) return false;
  const id = await sendTelegram(html);
  await remember(admin, id, "bot", plain(html)); // so follow-up questions make sense
  return true;
}
