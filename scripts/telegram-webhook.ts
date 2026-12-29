import { webhookSecret } from "../lib/telegram";

// Tells Telegram to send channel posts and messages to the live site. Run once per bot token.
async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: "https://sundeas.com/api/telegram",
      secret_token: webhookSecret(token),
      allowed_updates: ["message", "channel_post"],
      drop_pending_updates: true,
    }),
  });
  const { ok, description } = (await res.json()) as { ok: boolean; description?: string };
  console.log(ok ? "Webhook set" : `Failed: ${description}`);
}
main();
