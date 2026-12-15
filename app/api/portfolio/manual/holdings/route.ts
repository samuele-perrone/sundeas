import { createClient } from "@/lib/supabase/server";
import { ensureManualPortfolio } from "@/lib/manual-portfolio";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const { ticker, name, mode, quantity, avgBuyPrice, targetWeight } = await request.json();

  if (!ticker?.trim()) {
    return NextResponse.json({ error: "Ticker is required" }, { status: 400 });
  }
  if (mode === "amount" && !(Number(quantity) > 0)) {
    return NextResponse.json({ error: "Quantity is required when adding with an amount" }, { status: 400 });
  }

  const cleanTicker = ticker.trim().toUpperCase();

  try {
    const portfolio = await ensureManualPortfolio(supabase, user.id);

    const holding =
      mode === "watch"
        ? {
            portfolio_id: portfolio.id,
            ticker: cleanTicker,
            name: name?.trim() || cleanTicker,
            quantity: null,
            avg_buy_price: null,
            current_price: null,
            target_weight: targetWeight ? Number(targetWeight) : null,
          }
        : {
            portfolio_id: portfolio.id,
            ticker: cleanTicker,
            name: name?.trim() || cleanTicker,
            quantity: Number(quantity),
            avg_buy_price: avgBuyPrice ? Number(avgBuyPrice) : null,
            // No live price feed for manual holdings — seed with the buy price the user gave us.
            current_price: avgBuyPrice ? Number(avgBuyPrice) : null,
            target_weight: targetWeight ? Number(targetWeight) : null,
          };

    const { error } = await supabase
      .from("holdings")
      .upsert(holding, { onConflict: "portfolio_id,ticker" });

    if (error) throw error;

    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("Manual holding save failed:", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const { id } = await request.json();
  if (!id) return NextResponse.json({ error: "Holding id is required" }, { status: 400 });

  // RLS ("Users can manage own holdings") already scopes this delete to the caller's own portfolios.
  const { error } = await supabase.from("holdings").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
