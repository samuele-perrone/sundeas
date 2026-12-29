import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchQuote } from "@/lib/finnhub";
import { DIP_THRESHOLD } from "@/lib/research/dip";
import { alertMessages, strongChanges, withQuote, type AlertState } from "@/lib/research/dip-alerts";
import { rankDips } from "@/lib/research/dip-list";
import type { DipScanRow } from "@/lib/research/dip-scan";
import { applyNewsSignals, fetchDipNews, newsKey } from "@/lib/research/dip-signals";
import { sendTelegram } from "@/lib/telegram";

/**
 * Every 4 hours: refresh the latest scan with live prices and new headlines, then send a Telegram
 * message for companies that have just become a strong Buy or Sell. Lighter than the morning scan:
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
    admin.from("dip_alert_state").select("ticker, overall, alerted, alerted_at"),
  ]);
  if (rowsError || stateError) throw new Error(`dip watch read: ${(rowsError ?? stateError)!.message}`);
  const state = (stateRows ?? []) as AlertState[];
  const problems: string[] = [];

  // 1. Live prices (Finnhub free tier: 60 calls/minute).
  const checkedAt = new Date().toISOString();
  let rows: DipScanRow[] = [];
  for (const { data } of stored ?? []) {
    const row = data as DipScanRow;
    const started = Date.now();
    const quote = await fetchQuote(row.ticker).catch(() => null);
    if (!quote) problems.push(`${row.ticker}: no price`);
    rows.push(quote ? { ...withQuote(row, quote), checkedAt } : row);
    await sleep(Math.max(0, 1100 - (Date.now() - started)));
  }

  // 2. News, only where it could change something. A failed fetch keeps the previous signal.
  const dips = rows.filter((r) => r.drawdownPct >= DIP_THRESHOLD);
  const candidates = dips.filter((d) => d.newsSignal == null || d.trend !== "neutral");
  const { news, failed } = await fetchDipNews(candidates);
  problems.push(...failed.map((t) => `${t}: no news`));
  const toRead = candidates.filter((d) => news.has(d.ticker) && (d.newsSignal == null || d.newsKey !== newsKey(news.get(d.ticker)!)));
  if (toRead.length) {
    try {
      const read = new Map((await applyNewsSignals(toRead, news)).map((r) => [r.ticker, r]));
      rows = rows.map((r) => read.get(r.ticker) ?? r);
    } catch (err) {
      console.error("Dip watch: news read failed:", err);
      problems.push("news read failed");
    }
  }

  const { error: saveError } = await admin
    .from("dip_scans")
    .upsert(rows.map((row) => ({ scanned_on: last.scanned_on, ticker: row.ticker, name: row.name, data: row })), { onConflict: "scanned_on,ticker" });
  if (saveError) throw new Error(`dip_scans upsert: ${saveError.message}`);

  // 3. Tell the user about strong changes. The first run sends today's strong signals as a starting point.
  const now = new Date();
  const ranked = rankDips(rows);
  const changes = strongChanges(ranked, state, now);
  const first = state.length === 0;
  if (changes.length || first) {
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).format(now));
    const title = first
      ? changes.length ? "Sundeas is connected. Strong signals right now:" : "Sundeas is connected. No strong signals right now."
      : "Dip finder: strong change";
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://sundeas.com";
    // If this throws, the state below isn't saved, so the next run tries again.
    for (const m of alertMessages(changes, appUrl, title)) await sendTelegram(m, { silent: hour >= 22 || hour < 8 });
  }

  // 4. Remember what was seen and sent.
  const overall = new Map(ranked.map((d) => [d.row.ticker, d.overall]));
  const sent = new Set(changes.map((d) => d.row.ticker));
  const before = new Map(state.map((s) => [s.ticker, s]));
  const { error: stateSaveError } = await admin.from("dip_alert_state").upsert(
    rows.map((r) => ({
      ticker: r.ticker,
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
