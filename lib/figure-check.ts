/**
 * Catches statistics the model made up: every stat-like figure in its output must appear
 * somewhere in the data it was given (the prompt). Used by lib/insights.ts.
 *
 * "Stat-like" = a percentage, a currency amount, a decimal, or a range ending in "%"
 * ("20–30%"). Plain whole numbers ("3 funds", "FTSE 250", "15-year deal", "2027") are ignored:
 * they're usually counts, names or dates, and flagging them would mostly produce noise.
 */

const NUMBER = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;

// A figure in model output, with what makes it stat-like captured around it.
const OUTPUT_FIGURE = new RegExp(
  String.raw`([£$€])?\s?(${NUMBER})(?:\s?[–-]\s?(${NUMBER}))?(\s?(?:%|per\s?cent|percent))?`,
  "gi"
);

const toNumber = (s: string) => Math.abs(parseFloat(s.replace(/,/g, "")));

/** Every number that appears anywhere in the source text, as absolute values. */
function sourceNumbers(source: string): number[] {
  return Array.from(source.matchAll(new RegExp(NUMBER, "g")), (m) => toNumber(m[0]));
}

function isSourced(value: number, known: number[]): boolean {
  return known.some(
    (k) =>
      Math.abs(k - value) < 0.051 || // same figure, allowing rounding to 1 decimal
      (Number.isInteger(value) && Math.round(k) === value) // "≈4%" from 4.1
  );
}

/** Stat-like figures in `output` that don't appear in `source` (raw text as written). */
export function findUnsourcedFigures(output: string, source: string): string[] {
  const known = sourceNumbers(source);
  const bad: string[] = [];
  for (const m of output.matchAll(OUTPUT_FIGURE)) {
    const [raw, currency, first, second, percent] = m;
    const statLike = !!currency || !!percent || first.includes(".");
    if (!statLike) continue;
    const values = [first, second].filter(Boolean).map(toNumber);
    if (values.some((v) => !isSourced(v, known))) bad.push(raw.trim());
  }
  return [...new Set(bad)];
}

/** Every unsourced figure across several strings. */
export function unsourcedIn(texts: string[], source: string): string[] {
  return [...new Set(texts.flatMap((t) => findUnsourcedFigures(t, source)))];
}

/**
 * Drops the sentences that contain any of `figures`. If that would leave nothing,
 * returns the text unchanged (callers log it) rather than blanking a field.
 */
export function dropSentencesWith(text: string, figures: string[]): string {
  if (figures.length === 0) return text;
  const sentences = text.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => !figures.some((f) => s.includes(f)));
  return kept.length > 0 ? kept.join(" ") : text;
}
