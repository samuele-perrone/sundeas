import assert from "node:assert/strict";
import { it } from "node:test";
import type { Account } from "@/lib/t212-history";
import type { RankedDip } from "./dip-list";
import { changeLine, reviewMessage, slotFor, topDips } from "./telegram-review";
import { verdict } from "./telegram-verdict";

const holding = (ticker: string) => ({ ticker, symbol: ticker, name: ticker, value: 500, gain: -5, gainPct: -1, since: "2026-12-29", boughtAt: "", priceNow: "" });
const account = {
  totalValue: 7000, cash: 0, netDeposits: 6500, gain: 500, gainPct: 7.7, realised: 0, unrealised: 500, dividends: 0, firstDeposit: null, trades: [], byTicker: [],
  holdings: [holding("AAA"), holding("BBB"), holding("CCC"), holding("DDD")],
} satisfies Account;
const snapshots = [
  { taken_on: "2026-12-29", total_value: 6900, net_deposits: 6400 }, // gain 500
  { taken_on: "2026-12-30", total_value: 6980, net_deposits: 6500 }, // gain 480
];
const now = new Date("2026-12-30T19:00:00Z");
const dip = (ticker: string, news: string | null, trend: string) => ({ row: { ticker, name: ticker, drawdownPct: 20 }, news, trend }) as unknown as RankedDip;

it("follows the user's rule: both positive = BUY, either negative = SELL", () => {
  assert.equal(verdict("buy", "buy"), "BUY");
  assert.equal(verdict("sell", "buy"), "SELL");
  assert.equal(verdict("buy", "sell"), "SELL");
  assert.equal(verdict("neutral", "buy"), "HOLD");
  assert.equal(verdict(null, "buy"), "HOLD"); // unread news never makes a BUY
});

it("compares gains, so paying in £100 doesn't look like a profit", () => {
  assert.match(changeLine("evening", account, snapshots, "2026-12-30")!, /Today: \+£20\.00/);
  assert.match(changeLine("morning", account, snapshots, "2026-12-30")!, /Since yesterday: \+£0\.00/);
  assert.match(changeLine("morning", account, snapshots, "2027-01-02")!, /Since Wed,? 30 Dec/);
  assert.equal(changeLine("morning", account, [], "2026-12-30"), null);
});

it("suggests BUYs first, and never a SELL or something already owned", () => {
  const dips = [dip("WAIT1", "buy", "neutral"), dip("NEG", "buy", "sell"), dip("AAA", "buy", "buy"), dip("FLAT", "neutral", "neutral"), dip("GOOD", "buy", "buy")];
  assert.deepEqual(topDips(dips, ["AAA"]).map((d) => d.row.ticker), ["GOOD", "WAIT1"]);
});

it("puts what the user has first, then dips, and stays within one Telegram message", () => {
  const signals = { AAA: { news: "buy", chart: "buy" }, BBB: { news: "sell", newsReason: "AT&T <deal>", chart: "neutral" }, CCC: { news: null, chart: "neutral" }, DDD: null } as const;
  const text = reviewMessage("evening", { account, snapshots, signals, dips: [dip("GOOD", "buy", "buy"), dip("MAYBE", "buy", "neutral")] }, now);
  assert.match(text, /BUY AAA/);
  assert.match(text, /SELL BBB<\/b>.*\nNews negative: AT&amp;T &lt;deal&gt;/);
  assert.match(text, /HOLD CCC/);
  assert.match(text, /DDD<\/b>.*\nNo price data/);
  assert.match(text, /WAIT MAYBE/);
  assert.ok(text.indexOf("WHAT YOU HAVE") < text.indexOf("DIP SUGGESTIONS"));
  assert.match(text, /not financial advice/);
  assert.ok(text.length < 4096);
});

it("picks the slot from UK time", () => {
  assert.deepEqual(["2026-12-30T07:10Z", "2026-07-01T11:05Z", "2026-12-30T19:10Z", "2026-12-30T21:20Z"].map((t) => slotFor(new Date(t))), ["morning", "midday", "evening", "close"]);
});
