import type { SupabaseClient } from "@supabase/supabase-js";
import { loadAccount, type Account } from "@/lib/t212-history";
import type { MarketMover } from "./market-movers";
import type { Snapshot } from "./telegram-portfolio";

/** The owner's Trading 212 account (the bot has a single user: the superadmin). */
export async function loadMine(admin: SupabaseClient): Promise<{ account: Account; snapshots: Snapshot[]; briefing: string; movers: MarketMover[] } | null> {
  const { data: owner } = await admin.from("profiles").select("id").eq("role", "superadmin").limit(1).maybeSingle();
  if (!owner) return null;
  const { data: portfolio } = await admin
    .from("portfolios").select("id, t212_api_key, t212_api_secret").eq("user_id", owner.id).eq("source", "trading212").maybeSingle();
  if (!portfolio?.t212_api_key) return null;
  const [account, { data: snapshots }, { data: insight }] = await Promise.all([
    loadAccount(portfolio),
    admin.from("portfolio_snapshots").select("taken_on, total_value, net_deposits").eq("portfolio_id", portfolio.id).order("taken_on", { ascending: false }).limit(120),
    admin.from("insights").select("market_context").eq("portfolio_id", portfolio.id).order("generated_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const saved = insight?.market_context as { holdingSignals?: unknown; marketMovers?: MarketMover[] } | null;
  const signals = saved?.holdingSignals;
  return { account, snapshots: (snapshots ?? []) as Snapshot[], briefing: signals ? JSON.stringify(signals).slice(0, 3000) : "", movers: saved?.marketMovers ?? [] };
}
