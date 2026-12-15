"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function CashAvailableForm({ initialValue }: { initialValue: number | null }) {
  const router = useRouter();
  const [value, setValue] = useState(initialValue != null ? String(initialValue) : "");
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setState("loading");

    const res = await fetch("/api/portfolio/manual/cash", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cashAvailable: value }),
    });

    setState(res.ok ? "idle" : "error");
    if (res.ok) router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-center gap-2">
      <span className="text-sm text-[var(--muted)]">£</span>
      <input
        type="number"
        step="any"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Cash to invest"
        disabled={state === "loading"}
        className="w-32 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--foreground)] outline-none focus:border-[var(--accent)] disabled:opacity-50"
      />
      <button
        type="submit"
        disabled={state === "loading"}
        className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {state === "loading" ? "Saving…" : "Save"}
      </button>
      {state === "error" && <span className="text-xs text-red-600 dark:text-red-400">Failed to save</span>}
    </form>
  );
}
