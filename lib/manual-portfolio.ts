import type { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/** Every user gets at most one manual portfolio — created lazily on first manual add. */
export async function ensureManualPortfolio(supabase: SupabaseServerClient, userId: string) {
  const { data: existing } = await supabase
    .from("portfolios")
    .select("id")
    .eq("user_id", userId)
    .eq("source", "manual")
    .maybeSingle();

  if (existing) return existing;

  const { data: created, error } = await supabase
    .from("portfolios")
    .insert({ user_id: userId, name: "My holdings", source: "manual" })
    .select("id")
    .single();

  if (error || !created) throw new Error(error?.message ?? "Failed to create manual portfolio");
  return created;
}
