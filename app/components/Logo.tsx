/**
 * Sundeas "Horizon lines" logo: an outlined sun over three narrowing lines.
 * Single colour (currentColor) so it works navy-on-white and white-on-navy.
 */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M9 22a11 11 0 0 1 22 0" />
      <line x1="4" y1="26.5" x2="36" y2="26.5" />
      <line x1="10" y1="31.5" x2="30" y2="31.5" />
      <line x1="15" y1="36.5" x2="25" y2="36.5" />
    </svg>
  );
}

const SIZES = {
  sm: { mark: 26, text: "text-xl", gap: "gap-2" },
  md: { mark: 30, text: "text-[1.4rem]", gap: "gap-2.5" },
  lg: { mark: 40, text: "text-3xl", gap: "gap-3" },
} as const;

/** Mark + lower-case wordmark. Colour comes from the parent (defaults to the accent navy). */
export default function Logo({ size = "sm", className = "" }: { size?: keyof typeof SIZES; className?: string }) {
  const s = SIZES[size];
  return (
    <span className={`${/(^|\s)hidden(\s|$)/.test(className) ? "" : "inline-flex "}items-center ${s.gap} text-[var(--accent)] dark:text-white ${className}`}>
      <LogoMark size={s.mark} />
      <span className={`font-display font-semibold leading-none tracking-[-0.035em] ${s.text}`}>sundeas</span>
      <span className="sr-only">Sundeas</span>
    </span>
  );
}
