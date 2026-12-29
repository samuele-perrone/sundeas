import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchQuote } from "@/lib/finnhub";
import { DIP_THRESHOLD } from "@/lib/research/dip";
import { alertMessages, nextStreak, strongChanges, withQuote, type AlertState } from "@/lib/research/dip-alerts";
import { rankDips } from "@/lib/research/dip-list";
import type { DipScanRow } from "@/lib/research/dip-scan";
import { applyNewsSignals, fetchDipNews, newsKey } from "@/lib/research/dip-signals";
import { plain, remember } from "@/lib/research/telegram-memory";
import { sendTelegram } from "@/lib/telegram";

/**
 * Every 4 hours: refresh the latest scan with live prices and new headlines, then send a Telegram
 * message for companies whose two signals have agreed for two checks in a row. Lighter than the morning scan:
 * one quote per company, and Opus only reads companies whose newest headline changed and whose
 * price trend isn't neutral (a neutral trend can't make a strong signal).
 */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runDipWatch(admin: SupabaseClient) {
  const { data: last, error: lastError } = await admin
    .from("dip_scans").select("scanned_on").order("scanned_on", { ascending: false }).limit(1).maybeSingle();
  if (lastError) throw new Error(`dip_scans: ${lastError.message}`);
  if (!last) return { checked: 0, newsRead: 0, sent: 0, problems: ["no scan yet"] };
  const [{ data: stored, error: rowsError }, { data: stateRows, error: stateError }] = await Promise.all([
    admin.from("dip_scans").select("data").eq("scanned_on", last.scanned_on),
    admin.from("dip_alert_state").select("ticker, overall, alerted, alerted_at, streak"),
  ]);
  if (rowsError || stateError) throw new Error(`dip watch read: ${(rowsError ?? stateError)!.message}`);
  const state = (stateRows ?? []) as AlertState[];
  const problems: string[] = [];

  // 1. Live prices (Finnhub free tier: 60 calls/minute).
  const checkedAt = new Date().toISOString();
  let rows: DipScanRow[] = [];
  const moved = new Set<string>();
  for (const { data } of stored ?? []) {
    const row = data as DipScanRow;
    const started = Date.now();
    const quote = await fetchQuote(row.ticker).catch(() => null);
    if (!quote) problems.push(`${row.ticker}: no price`);
    if (quote && quote.price !== row.price) moved.add(row.ticker);
    rows.push(quote ? { ...withQuote(row, quote), checkedAt } : row);
    await sleep(Math.max(0, 1100 - (Date.now() - started)));
  }

  // 2. News, only where it could change something. A failed fetch keeps the previous signal.
  const dips = rows.filter((r) => r.drawdownPct >= DIP_THRESHOLD);
  const candidates = dips.filter((d) => d.newsSignal == null || d.trend !== "neutral");
  const { news, failed } = await fetchDipNews(candidates);
  problems.push(...failed.map((t) => `${t}: no news`));
  const toRead = candidates.filter((d) => news.has(d.ticker) && (d.newsSignal == null || d.newsKey !== newsKey(news.get(d.ticker)!)));
  const unread = new Set(failed); // news couldn't be refreshed: never alert on old news
  if (toRead.length) {
    try {
      const read = new Map((await applyNewsSignals(toRead, news)).map((r) => [r.ticker, r]));
      rows = rows.map((r) => read.get(r.ticker) ?? r);
      toRead.filter((d) => !read.has(d.ticker)).forEach((d) => unread.add(d.ticker));
    } catch (err) {
      console.error("Dip watch: news read failed:", err);
      problems.push("news read failed");
      toRead.forEach((d) => unread.add(d.ticker));
    }
  }

  const { error: saveError } = await admin
    .from("dip_scans")
    .upsert(rows.map((row) => ({ scanned_on: last.scanned_on, ticker: row.ticker, name: row.name, data: row })), { onConflict: "scanned_on,ticker" });
  if (saveError) throw new Error(`dip_scans upsert: ${saveError.message}`);

  // 3. Tell the user about confirmed changes.
  const now = new Date();
  const ranked = rankDips(rows);
  const changes = strongChanges(ranked.filter((d) => !unread.has(d.row.ticker)), state, moved, now);
  if (changes.length) {
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).format(now));
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://sundeas.com";
    // If this throws, the state below isn't saved, so the next run tries again.
    for (const m of alertMessages(changes, appUrl, "Dip finder: both signals now agree")) {
      const id = await sendTelegram(m, { silent: hour >= 22 || hour < 8 });
      await remember(admin, id, "bot", plain(m)); // so "why?" after an alert makes sense
    }
  }

  // 4. Remember what was seen and sent.
  const overall = new Map(ranked.map((d) => [d.row.ticker, d.overall]));
  const sent = new Set(changes.map((d) => d.row.ticker));
  const before = new Map(state.map((s) => [s.ticker, s]));
  const { error: stateSaveError } = await admin.from("dip_alert_state").upsert(
    rows.filter((r) => !unread.has(r.ticker)).map((r) => ({
      ticker: r.ticker,
      streak: nextStreak(before.get(r.ticker), overall.get(r.ticker) ?? "none", moved.has(r.ticker)),
      overall: overall.get(r.ticker) ?? "none",
      alerted: sent.has(r.ticker) ? overall.get(r.ticker)! : before.get(r.ticker)?.alerted ?? null,
      alerted_at: sent.has(r.ticker) ? now.toISOString() : before.get(r.ticker)?.alerted_at ?? null,
      updated_at: now.toISOString(),
    })),
    { onConflict: "ticker" }
  );
  if (stateSaveError) throw new Error(`dip_alert_state upsert: ${stateSaveError.message}`);

  return { checked: rows.length, newsRead: toRead.length, sent: changes.length, problems };
}
