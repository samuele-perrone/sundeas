import { after, NextRequest, NextResponse } from "next/server";
import { telegramReply } from "@/lib/research/telegram-reply";
import { createAdminClient } from "@/lib/supabase/admin";
import { isTelegramRequest, sendTelegram, telegramConfigured } from "@/lib/telegram";

// Telegram webhook: answers questions posted in the user's own channel or chat.
export const maxDuration = 300;

interface Post {
  message_id: number;
  chat: { id: number };
  from?: { is_bot?: boolean };
  text?: string;
  reply_to_message?: { text?: string };
}

export async function POST(request: NextRequest) {
  if (!telegramConfigured() || !isTelegramRequest(request.headers.get("x-telegram-bot-api-secret-token"))) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  const update = (await request.json().catch(() => null)) as { message?: Post; channel_post?: Post } | null;
  const post = update?.channel_post ?? update?.message;
  // Anyone can message a bot: only the configured chat gets answers.
  if (!post?.text || post.from?.is_bot || String(post.chat.id) !== process.env.TELEGRAM_CHAT_ID) {
    return NextResponse.json({ ok: true });
  }
  const { text, message_id: replyTo } = post;
  // Answer Telegram straight away (it re-sends slow requests), then do the work.
  after(async () => {
    try {
      await sendTelegram(await telegramReply(createAdminClient(), text, post.reply_to_message?.text ?? null), { replyTo });
    } catch (err) {
      console.error("Telegram reply failed:", err);
      await sendTelegram("Sorry, I couldn't answer that just now. Please try again in a minute.", { replyTo }).catch(() => {});
    }
  });
  return NextResponse.json({ ok: true });
}
