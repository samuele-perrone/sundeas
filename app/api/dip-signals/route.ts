import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runDipSignals } from "@/lib/research/dip-signals";

// Cron (vercel.json): news signal for each of today's dips, after the 07:30 price scan.
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  const result = await runDipSignals(createAdminClient());
  return NextResponse.json({ ok: true, ...result });
}
