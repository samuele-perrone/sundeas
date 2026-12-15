"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function DeleteHoldingButton({ holdingId }: { holdingId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleDelete() {
    setLoading(true);
    await fetch("/api/portfolio/manual/holdings", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: holdingId }),
    });
    router.refresh();
  }

  return (
    <button
      onClick={handleDelete}
      disabled={loading}
      className="text-xs text-[var(--muted)] transition-colors hover:text-red-500 disabled:opacity-50"
    >
      {loading ? "Removing…" : "Remove"}
    </button>
  );
}
