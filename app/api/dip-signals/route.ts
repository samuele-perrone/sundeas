import { NextRequest, NextResponse } from "next/server";
import { isCronRequest } from "@/lib/auth/cron";
import { createAdminClient } from "@/lib/supabase/admin";
import { runDipSignals } from "@/lib/research/dip-signals";

// Cron (vercel.json): news signal for each of today's dips, after the 06:00 (UK) price scan.
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  const result = await runDipSignals(createAdminClient());
  return NextResponse.json({ ok: true, ...result });
}
