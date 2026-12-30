import { NextRequest, NextResponse } from "next/server";
import { isCronRequest } from "@/lib/auth/cron";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildSummary, sendSummary } from "@/lib/research/telegram-summary";
import { telegramConfigured } from "@/lib/telegram";

// Schedule (vercel.json): 21:15 UK on weekdays. ?send=0 returns the text without sending it.
export const maxDuration = 120;

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  try {
    if (request.nextUrl.searchParams.get("send") === "0") return NextResponse.json({ ok: true, preview: await buildSummary(createAdminClient()) });
    if (!telegramConfigured()) return NextResponse.json({ ok: true, skipped: "Telegram not configured" });
    return NextResponse.json({ ok: true, sent: await sendSummary(createAdminClient()) });
  } catch (err) {
    console.error("Telegram summary failed:", err);
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "failed" }, { status: 500 });
  }
}
