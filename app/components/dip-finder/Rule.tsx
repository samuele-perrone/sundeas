import { RULE_NOTE, type DipLabel } from "@/lib/research/buy-rule";

const STYLE: Record<DipLabel, string> = {
  BUY: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300",
  HOLD: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
  WAIT: "bg-slate-100 text-slate-700 dark:bg-slate-400/15 dark:text-slate-300",
};

/** BUY, HOLD (already owned) or WAIT: the same labels as in the email and Telegram. */
export function LabelBadge({ label }: { label: DipLabel }) {
  return <span className={`inline-flex shrink-0 rounded-md px-2 py-0.5 text-xs font-bold ${STYLE[label]}`}>{label}</span>;
}

export function RuleLegend() {
  return <p className="text-xs leading-relaxed text-[var(--muted)]">{RULE_NOTE}</p>;
}
