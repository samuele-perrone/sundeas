import type { SupabaseClient } from "@supabase/supabase-js";

/** What was said in the Telegram chat, so follow-up questions make sense. */

export interface Remembered { message_id: number; role: "user" | "bot"; body: string; created_at: string }

const KEEP_DAYS = 30;
const RECENT = 20; // messages given to the AI
const MAX_CHARS = 12000;

const chatId = () => process.env.TELEGRAM_CHAT_ID!;

/** Telegram HTML back to plain text, without the source list and disclaimer. */
export function plain(html: string): string {
  return html
    .replace(/\n*<b>Sources<\/b>[\s\S]*$/, "")
    .replace(/\n*<i>[^<]*This is not financial advice\.[^<]*<\/i>\s*$/, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .trim();
}

/** Saves a message. Returns false if it was already saved, i.e. Telegram delivered it twice. */
export async function remember(admin: SupabaseClient, messageId: number, role: "user" | "bot", body: string): Promise<boolean> {
  const { error } = await admin.from("telegram_messages").insert({ chat_id: chatId(), message_id: messageId, role, body: body.slice(0, 4000) });
  if (error?.code === "23505") return false;
  if (error) console.error("Telegram memory: not saved:", error.message); // answering matters more than remembering
  return true;
}

/** The conversation before `beforeId`, oldest first. */
export async function recall(admin: SupabaseClient, beforeId: number): Promise<Remembered[]> {
  await admin.from("telegram_messages").delete().lt("created_at", new Date(Date.now() - KEEP_DAYS * 864e5).toISOString());
  const { data, error } = await admin
    .from("telegram_messages").select("message_id, role, body, created_at")
    .eq("chat_id", chatId()).neq("message_id", beforeId)
    .order("created_at", { ascending: false }).limit(RECENT);
  if (error) console.error("Telegram memory: not read:", error.message);
  return ((data ?? []) as Remembered[]).reverse();
}

export async function forget(admin: SupabaseClient): Promise<void> {
  const { error } = await admin.from("telegram_messages").delete().eq("chat_id", chatId());
  if (error) throw new Error(`Telegram memory: ${error.message}`);
}

/** As text for the prompt; the oldest messages go first when it's too long. */
export function transcript(messages: Remembered[]): string {
  const lines: string[] = [];
  let size = 0;
  for (const m of [...messages].reverse()) {
    const when = new Date(m.created_at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
    const line = `[${when}] ${m.role === "user" ? "Reader" : "You"}: ${m.body.slice(0, 1800)}`;
    if ((size += line.length) > MAX_CHARS) break;
    lines.unshift(line);
  }
  return lines.join("\n\n");
}
