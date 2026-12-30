import { NextRequest, NextResponse } from "next/server";
import { isCronRequest } from "@/lib/auth/cron";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildReview, sendReview, slotFor } from "@/lib/research/telegram-review";
import { telegramConfigured } from "@/lib/telegram";

// Schedule (vercel.json): 12:00 and 19:00 UK, and 21:15 on weekdays. The 07:00 one is sent by /api/sync-portfolios after the email.
// ?send=0 returns the text without sending it.
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const slot = slotFor(new Date());
  try {
    if (request.nextUrl.searchParams.get("send") === "0") return NextResponse.json({ ok: true, preview: await buildReview(createAdminClient(), slot) });
    if (!telegramConfigured()) return NextResponse.json({ ok: true, skipped: "Telegram not configured" });
    return NextResponse.json({ ok: true, sent: await sendReview(createAdminClient(), slot) });
  } catch (err) {
    console.error("Telegram review failed:", err);
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "failed" }, { status: 500 });
  }
}
