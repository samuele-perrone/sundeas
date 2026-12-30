import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeDeep } from "@/lib/emails/escape";
import { history, type Day } from "@/lib/market-stats";
import { sendTelegram } from "@/lib/telegram";
import { FOOTER } from "./telegram-command";
import { plain, remember } from "./telegram-memory";
import { HOLD_DAYS } from "./telegram-verdict";

/**
 * How the BUY labels have done against simply holding VWRP, in pounds with dividends, over the 3 months after each one.
 * Results are worked out from daily closes each time, so only the signal itself is stored (`buy_signals`).
 */

export interface BuySignal { ticker: string; name: string; signaled_on: string }
export interface Result { ticker: string; name: string; from: string; done: boolean; share: number; fund: number }

const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);

/** Change in % from the first close on or after `from` to the last close on or before `to`; null without two closes. */
export function changeBetween(days: Day[], from: string, to: string): number | null {
  const inside = days.filter((d) => d.date >= from && d.date <= to);
  return inside.length < 2 ? null : (inside.at(-1)!.close / inside[0].close - 1) * 100;
}

/** `usdPerGbp`: the exchange rate, because the shares are priced in dollars and the user's money is in pounds. */
export function score(signals: BuySignal[], prices: Record<string, Day[]>, fund: Day[], usdPerGbp: Day[], today: string): { results: Result[]; waiting: number } {
  const results = signals.flatMap((s): Result[] => {
    const end = addDays(s.signaled_on, HOLD_DAYS);
    const done = end < today;
    const to = done ? end : today;
    const [dollars, vwrp, rate] = [prices[s.ticker] ?? [], fund, usdPerGbp].map((d) => changeBetween(d, s.signaled_on, to));
    if (dollars == null || vwrp == null || rate == null) return [];
    return [{ ticker: s.ticker, name: s.name, from: s.signaled_on, done, share: ((1 + dollars / 100) / (1 + rate / 100) - 1) * 100, fund: vwrp }];
  });
  return { results, waiting: signals.length - results.length };
}

const pc = (n: number) => `${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(1)}%`;
const mean = (n: number[]) => n.reduce((s, x) => s + x, 0) / n.length;
const ENOUGH = 30;

export function scorecardMessage({ results, waiting }: { results: Result[]; waiting: number }): string {
  const section = (title: string, list: Result[]) => {
    if (!list.length) return [];
    const won = list.filter((r) => r.share > r.fund).length;
    return ["", `<b>${title}</b>`, `Beating VWRP: <b>${won} of ${list.length}</b>`, `Average: ${pc(mean(list.map((r) => r.share)))}, VWRP ${pc(mean(list.map((r) => r.fund)))}`];
  };
  const done = results.filter((r) => r.done);
  const open = results.filter((r) => !r.done);
  const latest = [...open].sort((a, b) => b.from.localeCompare(a.from)).slice(0, 10);
  return [
    "<b>BUY scorecard</b>",
    "Every BUY label against holding VWRP, in pounds, before currency fees.",
    ...section("Finished (3 months)", done),
    ...section("Still running", open),
    ...latest.map((r) => `${escapeDeep(r.ticker)}: ${pc(r.share)}, VWRP ${pc(r.fund)}`),
    ...(waiting ? ["", `${waiting} too new to measure.`] : []),
    ...(!results.length && !waiting ? ["", "No BUY labels recorded yet."] : []),
    "",
    done.length < ENOUGH ? `Too early to judge: ${done.length} finished, and at least ${ENOUGH} are needed.` : "Enough have finished to start judging the rule.",
    "",
    FOOTER,
  ].join("\n");
}

export async function buildScorecard(admin: SupabaseClient): Promise<string> {
  const { data, error } = await admin.from("buy_signals").select("ticker, name, signaled_on").order("signaled_on", { ascending: false }).limit(300);
  if (error) throw new Error(`buy_signals: ${error.message}`);
  const signals = (data ?? []) as BuySignal[];
  if (!signals.length) return scorecardMessage({ results: [], waiting: 0 });
  const [fund, rate] = await Promise.all([history("VWRP.L", "5y"), history("GBPUSD=X", "5y")]);
  if (!fund.length || !rate.length) throw new Error("Scorecard: VWRP or exchange-rate history unavailable");
  const tickers = [...new Set(signals.map((s) => s.ticker))];
  const prices: Record<string, Day[]> = {};
  for (let i = 0; i < tickers.length; i += 8) {
    await Promise.all(tickers.slice(i, i + 8).map(async (t) => void (prices[t] = await history(t.replace(".", "-"), "5y").catch(() => []))));
  }
  return scorecardMessage(score(signals, prices, fund, rate, new Date().toISOString().slice(0, 10)));
}

export async function sendScorecard(admin: SupabaseClient): Promise<void> {
  const html = await buildScorecard(admin);
  await remember(admin, await sendTelegram(html), "bot", plain(html));
}
