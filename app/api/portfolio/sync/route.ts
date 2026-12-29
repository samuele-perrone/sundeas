import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncT212Portfolio } from "@/lib/t212-sync";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const { portfolioId } = await request.json();

  const admin = createAdminClient();

  const { data: portfolio } = await admin
    .from("portfolios")
    .select("id, t212_api_key, t212_api_secret")
    .eq("id", portfolioId)
    .eq("user_id", user.id)
    .single();

  if (!portfolio?.t212_api_key) {
    return NextResponse.json({ error: "Portfolio not found" }, { status: 404 });
  }

  try {
    const { count, removed } = await syncT212Portfolio(admin, portfolio);
    return NextResponse.json({ ok: true, count, removed });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("Sync error:", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
