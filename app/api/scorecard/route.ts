import { NextRequest, NextResponse } from "next/server";
import { isCronRequest } from "@/lib/auth/cron";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildScorecard, sendScorecard } from "@/lib/research/scorecard";
import { telegramConfigured } from "@/lib/telegram";

// Schedule (vercel.json): Saturdays 10:00 UK. ?send=0 returns the text without sending it.
export const maxDuration = 120;

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  try {
    if (request.nextUrl.searchParams.get("send") === "0") return NextResponse.json({ ok: true, preview: await buildScorecard(createAdminClient()) });
    if (!telegramConfigured()) return NextResponse.json({ ok: true, skipped: "Telegram not configured" });
    await sendScorecard(createAdminClient());
    return NextResponse.json({ ok: true, sent: true });
  } catch (err) {
    console.error("Scorecard failed:", err);
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "failed" }, { status: 500 });
  }
}
