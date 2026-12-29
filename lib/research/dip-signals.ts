import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { askChecked } from "@/lib/ai";
import { dropSentencesWith } from "@/lib/figure-check";
import { fetchCompanyNews } from "@/lib/finnhub";
import { DIP_THRESHOLD } from "@/lib/research/dip";
import type { DipScanRow } from "@/lib/research/dip-scan";
import type { NewsArticle } from "@/lib/market-data";

/**
 * The news signal for each of today's dips (cron /api/dip-signals, daily 06:30 UK, after the 06:00
 * price scan): the last 3 days of each company's headlines, read by Opus in one call, giving
 * Buy / Sell / Neutral plus a one-line reason. Stored on the scan row as newsSignal/newsReason.
 */

const SignalsSchema = z.object({
  companies: z.array(z.object({ ticker: z.string(), signal: z.enum(["buy", "sell", "neutral"]), reason: z.string() })),
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const day = (offset: number) => new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10);

/** Headlines that name the company, newest first, deduped. */
function relevant(news: NewsArticle[], ticker: string, name: string): NewsArticle[] {
  const word = name.split(/[ .,&]/)[0];
  const byName = new RegExp(`\\b${word.replace(/[^A-Za-z0-9]/g, "")}\\b`, "i");
  const byTicker = new RegExp(`\\b${ticker}\\b`); // capitals only: COST, not "cost"
  const seen = new Set<string>();
  return news
    .filter((n) => (byName.test(n.headline) || byTicker.test(n.headline)) && !seen.has(n.headline) && seen.add(n.headline))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, 6);
}

export async function runDipSignals(admin: SupabaseClient): Promise<{ scannedOn: string | null; read: number }> {
  const { data: last } = await admin.from("dip_scans").select("scanned_on").order("scanned_on", { ascending: false }).limit(1).maybeSingle();
  if (!last) return { scannedOn: null, read: 0 };
  const { data: rows } = await admin.from("dip_scans").select("ticker, data").eq("scanned_on", last.scanned_on);
  const dips = (rows ?? []).map((r) => r.data as DipScanRow).filter((d) => d.drawdownPct >= DIP_THRESHOLD);
  if (dips.length === 0) return { scannedOn: last.scanned_on, read: 0 };

  // Finnhub free tier: 60 calls/minute.
  const newsBy = new Map<string, NewsArticle[]>();
  for (const d of dips) {
    const started = Date.now();
    newsBy.set(d.ticker, relevant(await fetchCompanyNews(d.ticker, day(3), day(0)), d.ticker, d.name));
    await sleep(Math.max(0, 1100 - (Date.now() - started)));
  }

  const block = dips
    .map((d) => {
      const n = newsBy.get(d.ticker) ?? [];
      return `${d.ticker} (${d.name}):\n${
        n.length ? n.map((x) => `  - ${x.publishedAt.slice(0, 10)} "${x.headline}"${x.summary ? ` — ${x.summary.slice(0, 160)}` : ""}`).join("\n") : "  - No company news in the last 3 days."
      }`;
    })
    .join("\n\n");

  const prompt = `For each company below, read its latest headlines and say what they mean for its share price over the coming weeks, for a beginner investor.

${block}

One entry per company in "companies": "ticker" exactly as written, "signal" ("buy" if the news is mainly good for the share price, "sell" if mainly bad, "neutral" if mixed, unimportant or there is no news), and "reason": at most 14 words in plain English naming the specific news (or "No notable company news" when there is none).

Rules: use only these headlines; no figures that aren't in them; never forecast a price. Educational, not advice.`;

  const { value, unsourced } = await askChecked(SignalsSchema, prompt, 12000, "Dip news signals", (v) => v.companies.map((c) => c.reason));
  const byTicker = new Map(value.companies.map((c) => [c.ticker.toUpperCase(), c]));

  let read = 0;
  for (const d of dips) {
    const c = byTicker.get(d.ticker);
    if (!c) continue;
    const reason = dropSentencesWith(c.reason, unsourced);
    const { error } = await admin
      .from("dip_scans")
      .update({ data: { ...d, newsSignal: c.signal, newsReason: unsourced.some((f) => c.reason.includes(f)) ? "" : reason } })
      .eq("scanned_on", last.scanned_on)
      .eq("ticker", d.ticker);
    if (!error) read++;
  }
  return { scannedOn: last.scanned_on, read };
}
