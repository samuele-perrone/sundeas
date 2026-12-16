"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/** Look up any company by ticker without a full page reload (client-side navigation). */
export default function TickerSearch() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const t = value.trim().toUpperCase();
        if (!/^[A-Z0-9.]{1,12}$/.test(t)) return;
        startTransition(() => router.push(`/dip-finder?t=${encodeURIComponent(t)}`));
      }}
      className="flex items-center gap-2"
    >
      <label htmlFor="ticker-search" className="sr-only">
        Check any company by its ticker symbol
      </label>
      <input
        id="ticker-search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Check any company, e.g. MU"
        autoComplete="off"
        className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)]"
      />
      <button
        type="submit"
        disabled={pending}
        className="h-10 shrink-0 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? "…" : "Check"}
      </button>
    </form>
  );
}
