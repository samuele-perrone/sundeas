import assert from "node:assert/strict";
import { it } from "node:test";
import type { Account } from "@/lib/t212-history";
import type { DipScanRow } from "./dip-scan";
import { changeLine, reviewMessage, slotFor, topDips } from "./telegram-review";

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
const dip = (ticker: string, drawdownPct: number, avg200: number) => ({ ticker, name: ticker, price: 100 - drawdownPct, drawdownPct, longTerm: { high: 100, avg200 }, newsSignal: "sell", newsReason: "AT&T <deal>" }) as DipScanRow;
const trend = { date: "2026-12-30", price: 80, high: 100, avg200: 90, type: "EQUITY" };

it("compares gains, so paying in £100 doesn't look like a profit", () => {
  assert.match(changeLine("evening", account, snapshots, "2026-12-30")!, /Today: \+£20\.00/);
  assert.match(changeLine("morning", account, snapshots, "2026-12-30")!, /Since yesterday: \+£0\.00/);
  assert.match(changeLine("morning", account, snapshots, "2027-01-02")!, /Since Wed,? 30 Dec/);
  assert.equal(changeLine("morning", account, [], "2026-12-30"), null);
});

it("suggests only dips that pass the rule and aren't owned, biggest dip first", () => {
  assert.deepEqual(topDips([dip("SMALL", 16, 50), dip("DOWN", 30, 90), dip("AAA", 20, 50), dip("BIG", 25, 50)], ["AAA"]).map((d) => d.ticker), ["BIG", "SMALL"]);
});

it("puts what the user has first, never says SELL, and reminds after 3 months", () => {
  const holdings = [holding("AAA"), { ...holding("BBB"), since: "2026-09-01" }, { ...holding("CCC"), since: "2026-01-01" }];
  const info = { AAA: { trend, news: "sell", newsReason: "bad" }, BBB: { trend }, CCC: { trend: { ...trend, type: "ETF" } } } as const;
  const text = reviewMessage("evening", { account: { ...account, holdings }, snapshots, info, scan: [dip("GOOD", 20, 50)] }, now);
  assert.match(text, /HOLD AAA<\/b>.*\n20% below its high, long-term trend down\nNews negative: bad/);
  assert.equal(text.match(/time to review/g)?.length, 1); // BBB only: AAA is new, CCC is a fund
  assert.match(text, /BUY GOOD<\/b>.*\n20% below its high, long-term trend up\nNews negative: AT&amp;T &lt;deal&gt;/);
  assert.doesNotMatch(text, /SELL/);
  assert.ok(text.indexOf("WHAT YOU HAVE") < text.indexOf("DIP SUGGESTIONS"));
  assert.match(text, /not financial advice/);
});

it("picks the slot from UK time", () => {
  assert.deepEqual(["2026-12-30T07:10Z", "2026-07-01T11:05Z", "2026-12-30T19:10Z", "2026-12-30T21:20Z"].map((t) => slotFor(new Date(t))), ["morning", "midday", "evening", "close"]);
});
