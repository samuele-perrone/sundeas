import { NextRequest, NextResponse } from "next/server";
import { isCronRequest } from "@/lib/auth/cron";
import { createAdminClient } from "@/lib/supabase/admin";
import { runDipWatch } from "@/lib/research/dip-watch";
import { telegramConfigured } from "@/lib/telegram";

// Schedule (vercel.json): every 4 hours, Telegram message when a company passes the BUY rule twice in a row.
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  // Nothing to send to: don't spend API calls.
  if (!telegramConfigured()) return NextResponse.json({ ok: true, skipped: "Telegram not configured" });
  try {
    return NextResponse.json({ ok: true, ...(await runDipWatch(createAdminClient())) });
  } catch (err) {
    console.error("Dip watch failed:", err);
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "failed" }, { status: 500 });
  }
}
