import { createClient } from "@/lib/supabase/server";

/**
 * The signed-in user if their profile has role "superadmin", else null.
 * Gates features that are still being tested (the Charts page, price alerts).
 */
export async function getSuperadmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  return profile?.role === "superadmin" ? { user, supabase } : null;
}
