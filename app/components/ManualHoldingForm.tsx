"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ManualHoldingForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"amount" | "watch">("amount");
  const [ticker, setTicker] = useState("");
  const [quantity, setQuantity] = useState("");
  const [avgBuyPrice, setAvgBuyPrice] = useState("");
  const [targetWeight, setTargetWeight] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setState("loading");
    setErrorMsg("");

    const res = await fetch("/api/portfolio/manual/holdings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ticker,
        mode,
        quantity: mode === "amount" ? quantity : undefined,
        avgBuyPrice: mode === "amount" ? avgBuyPrice || undefined : undefined,
        targetWeight: targetWeight || undefined,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error ?? "Something went wrong");
      setState("error");
      return;
    }

    setTicker("");
    setQuantity("");
    setAvgBuyPrice("");
    setTargetWeight("");
    setState("idle");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setMode("amount")}
          className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
            mode === "amount"
              ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
              : "border-[var(--border)] text-[var(--muted)]"
          }`}
        >
          Add with an amount
        </button>
        <button
          type="button"
          onClick={() => setMode("watch")}
          className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
            mode === "watch"
              ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
              : "border-[var(--border)] text-[var(--muted)]"
          }`}
        >
          Just watch it
        </button>
      </div>
      <p className="text-xs text-[var(--muted)]">
        {mode === "amount"
          ? "Counts toward your balance, allocation and P&L."
          : "Tracked for news and a BUY/SELL/HOLD signal only — no quantity or value is stored or shown."}
      </p>

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-[var(--foreground)]">Ticker</label>
        <input
          type="text"
          value={ticker}
          onChange={(e) => setTicker(e.target.value)}
          placeholder="e.g. VWRP"
          required
          disabled={state === "loading"}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-mono text-sm uppercase text-[var(--foreground)] outline-none placeholder:font-sans placeholder:normal-case placeholder:text-[var(--muted)] focus:border-[var(--accent)] disabled:opacity-50"
        />
      </div>

      {mode === "amount" && (
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-[var(--foreground)]">Quantity</label>
            <input
              type="number"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="0"
              required
              disabled={state === "loading"}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-[var(--accent)] disabled:opacity-50"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-[var(--foreground)]">Avg buy price</label>
            <input
              type="number"
              step="any"
              value={avgBuyPrice}
              onChange={(e) => setAvgBuyPrice(e.target.value)}
              placeholder="Optional"
              disabled={state === "loading"}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-[var(--accent)] disabled:opacity-50"
            />
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-[var(--foreground)]">Target weight %</label>
        <input
          type="number"
          step="any"
          value={targetWeight}
          onChange={(e) => setTargetWeight(e.target.value)}
          placeholder="Optional"
          disabled={state === "loading"}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm text-[var(--foreground)] outline-none focus:border-[var(--accent)] disabled:opacity-50"
        />
      </div>

      {state === "error" && <p className="text-sm text-red-600 dark:text-red-400">{errorMsg}</p>}

      <button
        type="submit"
        disabled={state === "loading"}
        className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {state === "loading" ? "Saving…" : "Add holding"}
      </button>
    </form>
  );
}
