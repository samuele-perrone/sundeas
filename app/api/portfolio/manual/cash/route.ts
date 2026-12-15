import { createClient } from "@/lib/supabase/server";
import { ensureManualPortfolio } from "@/lib/manual-portfolio";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const { cashAvailable } = await request.json();
  if (cashAvailable === undefined || cashAvailable === null || isNaN(Number(cashAvailable))) {
    return NextResponse.json({ error: "A valid cash amount is required" }, { status: 400 });
  }

  try {
    const portfolio = await ensureManualPortfolio(supabase, user.id);

    const { error } = await supabase
      .from("portfolios")
      .update({ cash_available: Number(cashAvailable) })
      .eq("id", portfolio.id);

    if (error) throw error;

    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
