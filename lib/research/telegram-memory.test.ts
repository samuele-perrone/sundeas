import assert from "node:assert/strict";
import { it } from "node:test";
import { plain, transcript, type Remembered } from "./telegram-memory";

it("turns a sent message back into plain text without sources or disclaimer", () => {
  const html = 'S&amp;P is <b>up</b> [1]\n\n<b>Sources</b>\n[1] <a href="https://x.com">X</a>\n\n<i>This is not financial advice. Past performance…</i>';
  assert.equal(plain(html), "S&P is up [1]");
  assert.equal(plain("Hi\n\n<i>This is not financial advice. Past.</i>"), "Hi");
});

it("keeps the newest messages, in order, when the conversation is too long", () => {
  const messages = Array.from({ length: 20 }, (_, i): Remembered => ({ message_id: i, role: i % 2 ? "bot" : "user", body: `m${i} ${"x".repeat(1500)}`, created_at: new Date(Date.UTC(2026, 11, 29, 10, i)).toISOString() }));
  const t = transcript(messages);
  assert.ok(t.length < 12500 && t.includes("m19") && !t.includes("m0 "));
  assert.ok(t.indexOf("m18") < t.indexOf("m19"));
  assert.match(t, /You: m19/);
});
