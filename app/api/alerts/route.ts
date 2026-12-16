import { NextRequest, NextResponse } from "next/server";
import { getSuperadmin } from "@/lib/auth/superadmin";

// Price alerts for the Charts page. Superadmin-only while the feature is being tested.
// Row-level security also limits every query to the caller's own alerts.

export async function POST(request: NextRequest) {
  const admin = await getSuperadmin();
  if (!admin) return NextResponse.json({ error: "Not available" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const ticker = String(body?.ticker ?? "").toUpperCase().trim();
  const avSymbol = String(body?.avSymbol ?? "").toUpperCase().trim();
  const direction = body?.direction;
  const level = Number(body?.level);
  const note = typeof body?.note === "string" ? body.note.slice(0, 200) : null;

  if (!/^[A-Z0-9.]{1,12}$/.test(ticker) || !/^[A-Z0-9.]{1,12}$/.test(avSymbol)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  if (direction !== "above" && direction !== "below") {
    return NextResponse.json({ error: "Direction must be above or below" }, { status: 400 });
  }
  if (!Number.isFinite(level) || level <= 0) {
    return NextResponse.json({ error: "Level must be a positive number" }, { status: 400 });
  }

  const { error } = await admin.supabase.from("price_alerts").insert({
    user_id: admin.user.id,
    ticker,
    av_symbol: avSymbol,
    direction,
    level,
    note,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const admin = await getSuperadmin();
  if (!admin) return NextResponse.json({ error: "Not available" }, { status: 404 });
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const { error } = await admin.supabase.from("price_alerts").delete().eq("id", id).eq("user_id", admin.user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
