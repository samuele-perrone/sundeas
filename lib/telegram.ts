import { createHmac, timingSafeEqual } from "node:crypto";

/** Sends one Telegram message (HTML subset: escape anything untrusted first). Throws if Telegram refuses it. */
export const telegramConfigured = () => !!process.env.TELEGRAM_BOT_TOKEN && !!process.env.TELEGRAM_CHAT_ID;

export async function sendTelegram(html: string, opts: { silent?: boolean; replyTo?: number } = {}): Promise<number> {
  // Never log the URL: it contains the bot token.
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: process.env.TELEGRAM_CHAT_ID,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      disable_notification: opts.silent ?? false,
      ...(opts.replyTo ? { reply_parameters: { message_id: opts.replyTo, allow_sending_without_reply: true } } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { description?: string } | null;
    throw new Error(`Telegram ${res.status}: ${body?.description ?? "no details"}`);
  }
  return ((await res.json()) as { result: { message_id: number } }).result.message_id;
}

/** Sent by Telegram with every webhook call. Derived from the bot token, so there's no extra secret to manage. */
export const webhookSecret = (token: string) => createHmac("sha256", token).update("sundeas-telegram-webhook").digest("hex");

export function isTelegramRequest(header: string | null): boolean {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !header) return false;
  const expected = Buffer.from(webhookSecret(token));
  const got = Buffer.from(header);
  return got.length === expected.length && timingSafeEqual(got, expected);
}
