import { escapeDeep } from "@/lib/emails/escape";
import type { RankedDip } from "./dip-list";
import { SIGNAL_LABEL } from "./signals";

/** Pure parts of the Telegram replies: understanding the message and formatting the list. */

export type Command = { kind: "help" } | { kind: "forget" } | { kind: "dips" } | { kind: "buys" } | { kind: "portfolio" } | { kind: "trades" } | { kind: "ask"; question: string };

export function parseCommand(text: string): Command {
  const clean = text.trim().replace(/^\/(\w+)(@\w+)?/, "$1").trim();
  const t = clean.toLowerCase().replace(/[?!.]+$/, "");
  if (["start", "help", "hi", "hello"].includes(t)) return { kind: "help" };
  if (["forget", "clear", "reset", "start over"].includes(t)) return { kind: "forget" };
  if (["dips", "list", "today's dips", "todays dips"].includes(t)) return { kind: "dips" };
  if (["portfolio", "my portfolio", "investments", "my investments", "progress", "my progress", "how am i doing"].includes(t)) return { kind: "portfolio" };
  if (["trades", "my trades", "history", "my history"].includes(t)) return { kind: "trades" };
  if (["better", "looking better", "buys", "buy", "new buys", "any buys", "any new buys"].includes(t)) return { kind: "buys" };
  return { kind: "ask", question: clean.slice(0, 500) };
}

/** Companies named in the text, by ticker (capitals, or the whole message) or by name. */
export function mentioned(text: string, universe: Record<string, string>): string[] {
  const whole = text.trim().replace(/[?!.]+$/, "").toUpperCase();
  return Object.entries(universe)
    .filter(([ticker, name]) => {
      if (whole === ticker) return true;
      // One-letter and everyday-word tickers (V, MA, COST) only count when written with a $ or in capitals.
      const tickerRe = ticker.length === 1 ? new RegExp(`\\$${ticker}\\b`) : new RegExp(`\\b${ticker}\\b`);
      return tickerRe.test(text) || new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text);
    })
    .map(([ticker]) => ticker);
}

export const FOOTER = "<i>This is not financial advice. Past performance is not a guarantee of future results.</i>";

export const HELP = `<b>What you can ask</b>
<b>dips</b>: today's list with both signals
<b>better</b>: only the companies where News and Price are both looking better
<b>portfolio</b>: what your Trading 212 account is worth and how it's doing
<b>trades</b>: your latest trades and results
Or ask anything about markets, e.g. <b>what do you think of the UK100?</b>, <b>gold or S&amp;P 500?</b>, <b>why is AMD down?</b>, <b>how have my US shares done?</b>

I remember our last 20 messages, for up to 30 days. Send <b>forget</b> to clear them.

I look up live prices, statistics and news, so questions can take up to a minute.`;

const ICON = { "both-buy": "🟢", "both-sell": "🔴", mixed: "⚪", pending: "⚪" } as const;

export function listMessage(dips: RankedDip[], title: string, updated: string): string {
  const lines = dips.map((d) => {
    const r = escapeDeep(d.row);
    return `${ICON[d.overall]} <b>${r.ticker}</b> ${r.name} −${r.drawdownPct.toFixed(0)}% · News ${d.news ? SIGNAL_LABEL[d.news] : "?"} · Price ${SIGNAL_LABEL[d.trend]}`;
  });
  return `<b>${title}</b>\n${updated}\n\n${lines.join("\n") || "None right now."}\n\n${FOOTER}`;
}
