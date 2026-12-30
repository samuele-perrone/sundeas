import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeDeep } from "@/lib/emails/escape";
import { getConstituentNews } from "@/lib/etf-constituents";
import type { NewsArticle } from "@/lib/market-data";
import { longTerm, type PriceTrend1y } from "@/lib/market-stats";
import { sendTelegram } from "@/lib/telegram";
import type { Account, HoldingNow } from "@/lib/t212-history";
import type { DipScanRow } from "./dip-scan";
import { applyNewsSignals, fetchDipNews } from "./dip-signals";
import type { Signal } from "./signals";
import { loadMine } from "./telegram-account";
import { FOOTER } from "./telegram-command";
import { plain, remember } from "./telegram-memory";
import { gbp, pct, signed, type Snapshot } from "./telegram-portfolio";
import { HOLD_DAYS, isBuy, newsLine, RULE_NOTE, trendLine } from "./telegram-verdict";

/**
 * The regular Telegram message (07:00 after the email, 12:00, 19:00, and 21:15 on weekdays), kept short on
 * purpose: what the user owns (HOLD, with a reminder after 3 months), then the dips marked BUY by the tested rule in
 * telegram-verdict.ts. The only AI part is reading headlines for the news line, which never decides a label.
 */

export type Slot = "morning" | "midday" | "evening" | "close";

const TITLE: Record<Slot, string> = { morning: "Good morning", midday: "Midday check", evening: "Evening check", close: "End of the day" };

export const slotFor = (now: Date): Slot => {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour < 10 ? "morning" : hour < 16 ? "midday" : hour < 21 ? "evening" : "close";
};

const shortDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Gain since the saved 07:00 value: today's later in the day, an earlier day's in the morning. */
export function changeLine(slot: Slot, a: Account, snapshots: Snapshot[], today: string): string | null {
  const base = snapshots
    .filter((s) => (slot === "morning" ? s.taken_on < today : s.taken_on <= today))
    .sort((x, y) => y.taken_on.localeCompare(x.taken_on))[0];
  if (!base) return null;
  const yesterday = new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10);
  const label = base.taken_on === today ? "Today" : base.taken_on === yesterday ? "Since yesterday" : `Since ${shortDate(base.taken_on)}`;
  // Compare gains, not values: paying money in isn't progress.
  const change = a.gain - (Number(base.total_value) - Number(base.net_deposits));
  return `${label}: ${signed(change)}${pct(Number(base.total_value) > 0 ? (change / Number(base.total_value)) * 100 : null)}`;
}

export interface HoldingInfo { trend: PriceTrend1y | null; news?: Signal; newsReason?: string }

export interface ReviewData {
  account: Account;
  snapshots: Snapshot[];
  info: Record<string, HoldingInfo>; // by ticker
  scan: DipScanRow[];
}

const MAX_DIPS = 5;

/** Dips to suggest: they pass the rule and aren't owned already. Biggest dip first. */
export const topDips = (scan: DipScanRow[], owned: string[]) =>
  scan.filter((r) => isBuy(r) && !owned.includes(r.ticker)).sort((a, b) => b.drawdownPct - a.drawdownPct).slice(0, MAX_DIPS);

export function reviewMessage(slot: Slot, d: ReviewData, now: Date): string {
  const today = now.toISOString().slice(0, 10);
  const change = changeLine(slot, d.account, d.snapshots, today);
  const owned = (h: HoldingNow) => {
    const i = d.info[h.ticker];
    // The rule is about holding a share for 3 months; funds are kept for the long term, so no reminder.
    const due = i?.trend?.type === "EQUITY" && now.getTime() - Date.parse(h.since) >= HOLD_DAYS * 864e5;
    return [
      `🟡 <b>HOLD ${escapeDeep(h.ticker)}</b> ${gbp(h.value)} (${signed(h.gain)})`,
      i?.trend ? trendLine(i.trend.price, i.trend) : trendLine(0, null),
      escapeDeep(newsLine(i?.news, i?.newsReason)),
      ...(due ? ["⏰ Held for 3 months: time to review it"] : []),
    ].join("\n");
  };
  const dips = topDips(d.scan, d.account.holdings.map((h) => h.ticker)).map((row) => {
    const r = escapeDeep(row);
    return `🟢 <b>BUY ${r.ticker}</b> ${r.name}\n${trendLine(row.price, row.longTerm)}\n${newsLine(row.newsSignal, r.newsReason)}`;
  });
  return [
    `<b>${TITLE[slot]}</b> · ${shortDate(today)}`,
    `Account: <b>${gbp(d.account.totalValue)}</b>`,
    ...(change ? [change] : []),
    `Overall: ${signed(d.account.gain)}${pct(d.account.gainPct)}`,
    "",
    "<b>WHAT YOU HAVE</b>",
    d.account.holdings.map(owned).join("\n\n") || "Nothing right now.",
    "",
    "<b>DIP SUGGESTIONS</b>",
    dips.join("\n\n") || "None right now.",
    "",
    `<i>${RULE_NOTE}</i>`,
    FOOTER,
  ].join("\n");
}

/** The latest scan's rows (every followed company, refreshed every 4 hours). */
async function latestScan(admin: SupabaseClient): Promise<DipScanRow[]> {
  const { data: last } = await admin.from("dip_scans").select("scanned_on").order("scanned_on", { ascending: false }).limit(1).maybeSingle();
  const { data: rows } = last ? await admin.from("dip_scans").select("data").eq("scanned_on", last.scanned_on) : { data: null };
  return (rows ?? []).map((r) => r.data as DipScanRow);
}

/** News signal per holding: the 3 latest days of headlines (for a fund, about its largest companies), read in one AI call. */
async function readNews(holdings: HoldingNow[]): Promise<Map<string, DipScanRow>> {
  const news = new Map<string, NewsArticle[]>();
  const day = (ago: number) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
  const asRow = (h: HoldingNow) => ({ ticker: h.ticker, name: h.name }) as DipScanRow; // only these two fields are read
  for (const h of holdings) {
    const fund = await getConstituentNews(h.ticker, day(3), day(0)).catch(() => null);
    if (fund?.length) news.set(h.ticker, fund.map((n) => ({ ...n, headline: `${n.about}: ${n.headline}` })));
    else if (!fund && /^[A-Z]{1,5}$/.test(h.symbol ?? "")) (await fetchDipNews([asRow(h)])).news.forEach((n, t) => news.set(t, n));
  }
  const readable = holdings.filter((h) => news.has(h.ticker));
  if (!readable.length) return new Map();
  return new Map((await applyNewsSignals(readable.map(asRow), news)).map((r) => [r.ticker, r]));
}

/** Null when there's nothing to say: no account, or (end of the day) no market traded. */
export async function buildReview(admin: SupabaseClient, slot: Slot): Promise<string | null> {
  const now = new Date();
  const [mine, scan] = await Promise.all([loadMine(admin), latestScan(admin)]);
  if (!mine) return null;
  const { holdings } = mine.account;
  const trends = new Map(await Promise.all(holdings.map(async (h) => [h.ticker, h.symbol ? await longTerm(h.symbol).catch(() => null) : null] as const)));
  const known = [...trends.values()].filter((t) => t != null);
  if (slot === "close" && known.length && !known.some((t) => t.date === now.toISOString().slice(0, 10))) return null; // bank holiday

  const news = await readNews(holdings).catch((err) => (console.error("Telegram review: news not read:", err), new Map<string, DipScanRow>()));
  const info = Object.fromEntries(
    holdings.map((h): [string, HoldingInfo] => [h.ticker, { trend: trends.get(h.ticker) ?? null, news: news.get(h.ticker)?.newsSignal, newsReason: news.get(h.ticker)?.newsReason }])
  );
  return reviewMessage(slot, { ...mine, info, scan }, now);
}

export async function sendReview(admin: SupabaseClient, slot: Slot): Promise<boolean> {
  const html = await buildReview(admin, slot);
  if (!html) return false;
  await remember(admin, await sendTelegram(html), "bot", plain(html)); // so follow-up questions make sense
  return true;
}
