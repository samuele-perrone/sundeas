"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Create a price alert for the ticker on screen. Checked against each day's close by the 08:00 sync. */
export function AlertForm({ ticker, avSymbol, suggestedLevel }: { ticker: string; avSymbol: string; suggestedLevel: number }) {
  const router = useRouter();
  const [direction, setDirection] = useState<"above" | "below">("above");
  const [level, setLevel] = useState(suggestedLevel.toFixed(2));
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("saving");
    const res = await fetch("/api/alerts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ticker, avSymbol, direction, level: Number(level) }),
    });
    if (res.ok) {
      setState("idle");
      router.refresh();
    } else {
      setState("error");
      setError((await res.json().catch(() => ({}))).error ?? "Couldn't save the alert");
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-xs text-[var(--muted)]">
        Email me when {ticker} closes
        <select
          value={direction}
          onChange={(e) => setDirection(e.target.value as "above" | "below")}
          className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)]"
        >
          <option value="above">above</option>
          <option value="below">below</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-[var(--muted)]">
        Price
        <input
          type="number"
          step="any"
          min="0"
          required
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          className="h-10 w-32 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)]"
        />
      </label>
      <button
        type="submit"
        disabled={state === "saving"}
        className="h-10 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-50"
      >
        {state === "saving" ? "Saving…" : "Add alert"}
      </button>
      {state === "error" && <p className="w-full text-xs text-red-600 dark:text-red-400">{error}</p>}
    </form>
  );
}

export function DeleteAlertButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch(`/api/alerts?id=${id}`, { method: "DELETE" });
        router.refresh();
      }}
      className="h-8 rounded-lg px-3 text-xs font-medium text-[var(--muted)] hover:bg-[var(--background)] hover:text-[var(--foreground)] disabled:opacity-50"
    >
      {busy ? "Removing…" : "Remove"}
    </button>
  );
}
