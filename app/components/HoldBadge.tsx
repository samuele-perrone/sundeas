/** Everything the user owns shows HOLD: no signal for selling has passed a test (lib/research/buy-rule.ts). */
export default function HoldBadge() {
  return <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">HOLD</span>;
}
