import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { dropSentencesWith, unsourcedIn } from "@/lib/figure-check";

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


export interface ClientTool {
  definition: Anthropic.Tool;
  run: (input: unknown) => Promise<string>;
}

export interface ResearchAnswer {
  text: string; // cited passages carry [1], [2]… matching `sources`
  sources: { title: string; url: string }[];
}

const MAX_ROUNDS = 8;

/**
 * A question Claude can research: it may call `tools` and search the web, then answers in plain text.
 * Figure check: numbers must come from the prompt, a tool result or a cited web page; one retry, then
 * the sentences with unsourced numbers are dropped.
 */
export async function research(prompt: string, tools: ClientTool[], label: string): Promise<ResearchAnswer> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
  const definitions: Anthropic.ToolUnion[] = [
    ...tools.map((t) => t.definition),
    // "direct": results go straight to Claude, so every web claim carries a citation we can show.
    { type: "web_search_20260209", name: "web_search", max_uses: 4, allowed_callers: ["direct"], user_location: { type: "approximate", country: "GB", timezone: "Europe/London" } },
  ];
  let data = prompt;
  let retried = false;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const res = await anthropic.messages.create(
      { model: MODEL, max_tokens: 16000, output_config: { effort: EFFORT }, cache_control: { type: "ephemeral" }, tools: definitions, messages },
      { timeout: 120_000 }
    );
    if (res.stop_reason === "refusal") throw new Error(`${label}: Claude declined (${res.stop_details?.category ?? "no category"})`);
    if (res.stop_reason === "max_tokens") throw new Error(`${label}: reply cut off`);
    messages.push({ role: "assistant", content: res.content });
    if (res.stop_reason === "pause_turn") continue; // a long search: sending it back resumes it

    const calls = res.content.filter((b) => b.type === "tool_use");
    if (calls.length) {
      const results = await Promise.all(
        calls.map(async (call): Promise<Anthropic.ToolResultBlockParam> => {
          try {
            const tool = tools.find((t) => t.definition.name === call.name);
            if (!tool) throw new Error(`unknown tool ${call.name}`);
            const content = await tool.run(call.input);
            data += `\n${content}`;
            return { type: "tool_result", tool_use_id: call.id, content };
          } catch (err) {
            console.error(`${label}: tool ${call.name} failed:`, err);
            return { type: "tool_result", tool_use_id: call.id, content: "This lookup failed. Continue without it.", is_error: true };
          }
        })
      );
      messages.push({ role: "user", content: results });
      continue;
    }

    // The answer is the text after the last search; anything before it is "let me look that up".
    const lastTool = res.content.findLastIndex((b) => b.type !== "text" && b.type !== "thinking" && b.type !== "redacted_thinking");
    const blocks = res.content.slice(lastTool + 1).filter((b) => b.type === "text");
    const sources: ResearchAnswer["sources"] = [];
    let cited = "";
    const text = blocks
      .map((b) => {
        const refs = new Set<number>();
        for (const c of b.citations ?? []) {
          if (c.type !== "web_search_result_location") continue;
          cited += `\n${c.cited_text}\n${b.text}`;
          let i = sources.findIndex((s) => s.url === c.url);
          if (i < 0) i = sources.push({ title: c.title ?? c.url, url: c.url }) - 1;
          refs.add(i + 1);
        }
        return refs.size ? `${b.text.trimEnd()} ${[...refs].map((r) => `[${r}]`).join("")}${/\s$/.test(b.text) ? b.text.slice(b.text.trimEnd().length) : ""}` : b.text;
      })
      .join("")
      .trim();
    if (!text) throw new Error(`${label}: empty answer`);

    const unsourced = unsourcedIn([text], data + cited);
    if (unsourced.length && !retried) {
      retried = true;
      console.warn(`${label}: figures without a source (${unsourced.join(", ")}); retrying once`);
      messages.push({ role: "user", content: `These figures in your answer aren't in the data, a tool result or a cited page: ${unsourced.join(", ")}. Write the whole answer again without them, or look them up and cite them. Reply with the answer only.` });
      continue;
    }
    return { text: dropSentencesWith(text, unsourced), sources };
  }
  throw new Error(`${label}: no answer after ${MAX_ROUNDS} rounds`);
}
