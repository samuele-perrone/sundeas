import assert from "node:assert/strict";
import { it } from "node:test";
import type { Account } from "@/lib/t212-history";
import { changeLine, summaryMessage } from "./telegram-summary";

const account = {
  totalValue: 7000, cash: 100, netDeposits: 6500, gain: 500, gainPct: 7.7, realised: 0, unrealised: 500, dividends: 0, firstDeposit: null, trades: [], byTicker: [],
  holdings: [{ ticker: "MSFT", symbol: "MSFT", name: "Microsoft", value: 500, gain: 0, gainPct: 0, since: "2026-12-29", boughtAt: "", priceNow: "" }],
} satisfies Account;
const snapshots = [
  { taken_on: "2026-12-29", total_value: 6900, net_deposits: 6400 }, // gain 500
  { taken_on: "2026-12-30", total_value: 6980, net_deposits: 6500 }, // gain 480
];

it("compares gains, so paying in £100 doesn't look like a profit", () => {
  assert.match(changeLine("evening", account, snapshots, "2026-12-30")!, /Today: <b>\+£20\.00/);
  assert.match(changeLine("morning", account, snapshots, "2026-12-30")!, /Since yesterday: <b>\+£0\.00/);
  assert.match(changeLine("morning", account, snapshots, "2027-01-02")!, /Since Wed,? 30 Dec/);
  assert.equal(changeLine("morning", account, [], "2026-12-30"), null);
});

it("dates a move that isn't from today, and mentions the email only when it was sent", () => {
  const data = { account, snapshots, moves: { MSFT: { date: "2026-12-29", pct: -1.24 }, "^FTSE": { date: "2026-12-30", pct: 0.5 } }, dips: [], movers: [], emailed: false };
  const text = summaryMessage("evening", data, "2026-12-30");
  assert.match(text, /MSFT: −1\.2% on Tue,? 29 Dec/);
  assert.match(text, /FTSE 100 \(UK\): \+0\.5%\n/);
  assert.match(text, /S&amp;P 500 \(US\): no price change/);
  assert.match(text, /not financial advice/);
  assert.doesNotMatch(text, /email/);
  assert.match(summaryMessage("morning", { ...data, emailed: true }, "2026-12-30"), /in your email/);
});
