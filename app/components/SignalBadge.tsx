import { VERDICT_LABEL } from "@/lib/research/signals";

const STYLE: Record<"BUY" | "SELL" | "HOLD", string> = {
  BUY: "bg-emerald-100 text-emerald-800",
  SELL: "bg-red-100 text-red-800",
  HOLD: "bg-amber-100 text-amber-800",
};

export default function SignalBadge({ verdict }: { verdict: "BUY" | "SELL" | "HOLD" }) {
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${STYLE[verdict]}`}>{VERDICT_LABEL[verdict]}</span>;
}
