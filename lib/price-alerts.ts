import type { SupabaseClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { fetchDailyCandles } from "@/lib/alphavantage";
import { escapeDeep } from "@/lib/emails/escape";

/**
 * Daily price-alert check (run by the 08:00 sync): an active alert fires when the latest daily
 * close is above/below its level. Each alert fires once: it's emailed, then marked triggered.
 */
export async function checkPriceAlerts(admin: SupabaseClient): Promise<{ checked: number; triggered: number }> {
  const { data: alerts } = await admin
    .from("price_alerts")
    .select("id, user_id, ticker, av_symbol, direction, level, note")
    .eq("active", true);
  if (!alerts?.length) return { checked: 0, triggered: 0 };

  const resend = new Resend(process.env.RESEND_API_KEY);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://sundeas.com";
  const latest = new Map<string, { time: string; close: number } | null>();
  let triggered = 0;

  for (const a of alerts) {
    if (!latest.has(a.av_symbol)) {
      // Not the page's 12h cache: that can still hold the previous day's close at 08:00.
      const candles = await fetchDailyCandles(a.av_symbol).catch((err) => {
        console.warn(`Price alerts: no data for ${a.av_symbol}:`, err);
        return null;
      });
      const last = candles?.[candles.length - 1];
      latest.set(a.av_symbol, last ? { time: last.time, close: last.close } : null);
    }
    const last = latest.get(a.av_symbol);
    if (!last) continue;
    const level = Number(a.level);
    const hit = a.direction === "above" ? last.close > level : last.close < level;
    if (!hit) continue;

    const { data: u } = await admin.auth.admin.getUserById(a.user_id);
    const email = u?.user?.email;
    if (email) {
      const price = last.close.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const lvl = level.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const { error: sendError } = await resend.emails.send({
        from: process.env.RESEND_FROM!,
        to: email,
        subject: `${a.ticker} closed ${a.direction} ${lvl}`,
        html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;color:#0b1730;">
  <p style="font-size:18px;font-weight:700;margin:0 0 8px;">${a.ticker} closed ${a.direction} ${lvl}</p>
  <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">The ${last.time} close was <strong>${price}</strong>, ${a.direction} your alert level of ${lvl}.${a.note ? ` Your note: ${escapeDeep(String(a.note))}` : ""}</p>
  <p style="margin:0 0 16px;"><a href="${appUrl}/dip-finder?t=${encodeURIComponent(a.ticker)}" style="display:inline-block;background:#1e3a8a;color:#fff;font-size:14px;font-weight:600;text-decoration:none;padding:10px 20px;border-radius:999px;">See the full check →</a></p>
  <p style="font-size:11px;color:#5b6b82;margin:0;">This alert has now been switched off. Prices are daily closes and may be delayed. This is not financial advice. Past performance is not a guarantee of future results.</p>
</div>`,
      });
      if (sendError) {
        console.error(`Price alert ${a.id} not sent, will retry tomorrow:`, sendError);
        continue; // stays active
      }
    }
    await admin
      .from("price_alerts")
      .update({ active: false, triggered_at: new Date().toISOString(), triggered_price: last.close })
      .eq("id", a.id);
    triggered++;
  }
  return { checked: alerts.length, triggered };
}
