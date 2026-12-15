import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import ManualHoldingForm from "@/app/components/ManualHoldingForm";
import CashAvailableForm from "@/app/components/CashAvailableForm";
import DeleteHoldingButton from "@/app/components/DeleteHoldingButton";

export const metadata = { title: "Settings — Sundeas AI" };

export default async function SettingsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [{ data: t212Portfolio }, { data: manualPortfolio }] = await Promise.all([
    supabase
      .from("portfolios")
      .select("id, cash_available")
      .eq("user_id", user!.id)
      .eq("source", "trading212")
      .maybeSingle(),
    supabase
      .from("portfolios")
      .select("id, cash_available")
      .eq("user_id", user!.id)
      .eq("source", "manual")
      .maybeSingle(),
  ]);

  const { data: manualHoldings } = manualPortfolio
    ? await supabase
        .from("holdings")
        .select("id, ticker, name, quantity, avg_buy_price, target_weight")
        .eq("portfolio_id", manualPortfolio.id)
        .order("created_at", { ascending: true })
    : { data: [] };

  const totalCash = (t212Portfolio?.cash_available ?? 0) + (manualPortfolio?.cash_available ?? 0);
  const trackedHoldings = (manualHoldings ?? []).filter((h) => h.quantity != null);
  const watchHoldings = (manualHoldings ?? []).filter((h) => h.quantity == null);

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10">
      <h1 className="mb-1 text-2xl font-bold text-[var(--foreground)]">Account &amp; Settings</h1>
      <p className="mb-8 text-[var(--muted)]">Manage your balance, holdings, and Trading 212 connection.</p>

      {/* Trading 212 integration — always visible, connected or not */}
      <div className="mb-6 flex items-center justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-center gap-3">
          <span className="text-2xl">🔗</span>
          <div>
            <p className="font-semibold text-[var(--foreground)]">Works with Trading 212</p>
            <p className="text-sm text-[var(--muted)]">
              {t212Portfolio
                ? "Connected — holdings and cash sync automatically."
                : "Connect your read-only API key to sync holdings and cash automatically."}
            </p>
          </div>
        </div>
        <Link
          href="/portfolio/connect"
          className="shrink-0 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
        >
          {t212Portfolio ? "Manage" : "Connect"}
        </Link>
      </div>

      {/* Balance */}
      <div className="mb-8 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <p className="text-xs font-medium text-[var(--muted)]">Cash available to invest</p>
        <p className="mt-1 mb-3 text-2xl font-bold text-[var(--foreground)]">
          £{totalCash.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </p>
        <CashAvailableForm initialValue={manualPortfolio?.cash_available ?? null} />
        {t212Portfolio && (
          <p className="mt-2 text-xs text-[var(--muted)]">
            Includes your synced Trading 212 cash balance. The field above is for cash held outside Trading 212.
          </p>
        )}
      </div>

      {/* Holdings you're tracking with an amount */}
      <div className="mb-8">
        <h2 className="mb-3 text-base font-semibold text-[var(--foreground)]">Manual holdings</h2>
        {trackedHoldings.length > 0 ? (
          <div className="flex flex-col gap-2">
            {trackedHoldings.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
              >
                <div>
                  <span className="font-semibold text-[var(--foreground)]">{h.name ?? h.ticker}</span>
                  <span className="ml-2 text-xs text-[var(--muted)]">{h.ticker}</span>
                  <p className="text-xs text-[var(--muted)]">
                    {h.quantity} units{h.avg_buy_price ? ` @ £${h.avg_buy_price}` : ""}
                    {h.target_weight ? ` · target ${h.target_weight}%` : ""}
                  </p>
                </div>
                <DeleteHoldingButton holdingId={h.id} />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--muted)]">No manual holdings with an amount yet.</p>
        )}
      </div>

      {/* Watch-only holdings */}
      <div className="mb-8">
        <h2 className="mb-3 text-base font-semibold text-[var(--foreground)]">Just watching</h2>
        <p className="mb-3 text-xs text-[var(--muted)]">
          News and a signal, no quantity or value tracked or shown.
        </p>
        {watchHoldings.length > 0 ? (
          <div className="flex flex-col gap-2">
            {watchHoldings.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
              >
                <div>
                  <span className="font-semibold text-[var(--foreground)]">{h.name ?? h.ticker}</span>
                  <span className="ml-2 text-xs text-[var(--muted)]">{h.ticker}</span>
                  {h.target_weight && (
                    <p className="text-xs text-[var(--muted)]">target {h.target_weight}%</p>
                  )}
                </div>
                <DeleteHoldingButton holdingId={h.id} />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--muted)]">Nothing on your watch list yet.</p>
        )}
      </div>

      {/* Add */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
        <h2 className="mb-4 text-base font-semibold text-[var(--foreground)]">Add a holding</h2>
        <ManualHoldingForm />
      </div>
    </div>
  );
}
