import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runDipScan } from "@/lib/research/dip-scan";

// Cron (vercel.json): daily dip finder for the Charts page. ~2.5 minutes (Finnhub rate limit).
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  const result = await runDipScan(createAdminClient());
  return NextResponse.json({ ok: true, ...result });
}
