/** Sends one Telegram message (HTML subset: escape anything untrusted first). Throws if Telegram refuses it. */
export const telegramConfigured = () => !!process.env.TELEGRAM_BOT_TOKEN && !!process.env.TELEGRAM_CHAT_ID;

export async function sendTelegram(html: string, opts: { silent?: boolean } = {}): Promise<void> {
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
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { description?: string } | null;
    throw new Error(`Telegram ${res.status}: ${body?.description ?? "no details"}`);
  }
}
