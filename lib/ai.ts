import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { unsourcedIn } from "@/lib/figure-check";

/**
 * Shared Claude helpers: structured outputs (guaranteed JSON shape) + the figure check
 * (every %, amount or decimal must appear in the prompt's data). Used by the daily briefing
 * (lib/insights.ts) and the Charts page read (lib/research/read.ts).
 */
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Claude Opus 5.5: thinking is always on (adaptive); effort controls depth, latency and cost.
// Its default effort is "medium" — set explicitly so a default change can't shift behaviour.
export const MODEL = "claude-opus-5-5";
export const EFFORT = "medium" as const;

/** One structured request. Throws on a refusal, a cut-off reply or an unparsable one. */
export async function ask<S extends z.ZodType>(schema: S, prompt: string, maxTokens: number, label: string): Promise<z.infer<S>> {
  const res = await anthropic.messages.parse({
    model: MODEL,
    max_tokens: maxTokens, // covers thinking + reply
    output_config: { effort: EFFORT, format: zodOutputFormat(schema) },
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason === "refusal") {
    throw new Error(`${label}: Claude declined (${res.stop_details?.category ?? "no category"})`);
  }
  if (res.stop_reason === "max_tokens") throw new Error(`${label}: reply cut off at max_tokens=${maxTokens}`);
  if (!res.parsed_output) throw new Error(`${label}: no parsable output`);
  return res.parsed_output as z.infer<S>;
}

/**
 * ask() plus the figure check: any percentage/amount/decimal in the reply must appear in the
 * prompt's data. One retry naming the offenders; whatever is still unsourced is returned so the
 * caller can drop those sentences.
 */
export async function askChecked<S extends z.ZodType>(
  schema: S,
  prompt: string,
  maxTokens: number,
  label: string,
  texts: (v: z.infer<S>) => string[]
): Promise<{ value: z.infer<S>; unsourced: string[] }> {
  let value = await ask(schema, prompt, maxTokens, label);
  let unsourced = unsourcedIn(texts(value), prompt);
  if (unsourced.length > 0) {
    console.warn(`${label}: figures not in the data (${unsourced.join(", ")}); retrying once`);
    value = await ask(
      schema,
      `${prompt}\n\nA previous draft used these figures, which are NOT in the data above: ${unsourced.join(", ")}. Write it again without them; describe direction or size in words instead.`,
      maxTokens,
      label
    );
    unsourced = unsourcedIn(texts(value), prompt);
    if (unsourced.length > 0) console.warn(`${label}: still unsourced after retry (${unsourced.join(", ")}); dropping those sentences`);
  }
  return { value, unsourced };
}

