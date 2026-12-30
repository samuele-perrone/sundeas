import assert from "node:assert/strict";
import { it } from "node:test";
import type { Account } from "@/lib/t212-history";
import type { RankedDip } from "./dip-list";
import { plain } from "./telegram-memory";
import { concentration, reviewMessages, slotFor, topDips } from "./telegram-review";
import { changeLine, moveText, summaryMessage } from "./telegram-summary";

const holding = (ticker: string, symbol: string, name: string, value: number) => ({ ticker, symbol, name, value, gain: 0, gainPct: 0, since: "2026-12-29", boughtAt: "", priceNow: "" });
const account = {
  totalValue: 7000, cash: 0, netDeposits: 6500, gain: 500, gainPct: 7.7, realised: 0, unrealised: 500, dividends: 0, firstDeposit: null, trades: [], byTicker: [],
  holdings: [holding("VWRP", "VWRP.L", "Vanguard FTSE All-World", 6300), holding("MSFT", "MSFT", "Microsoft", 700)],
} satisfies Account;
const snapshots = [
  { taken_on: "2026-12-29", total_value: 6900, net_deposits: 6400 }, // gain 500
  { taken_on: "2026-12-30", total_value: 6980, net_deposits: 6500 }, // gain 480
];
const evening = new Date("2026-12-30T19:00:00Z"); // UK closed, US open
const moves = { MSFT: { date: "2026-12-30", pct: -1.24 }, "VWRP.L": { date: "2026-12-30", pct: 0.5 } };
const dip = (ticker: string, news: string, trend: string, overall: string) => ({ row: { ticker, name: ticker, drawdownPct: 20 }, news, trend, overall, label: "" }) as unknown as RankedDip;

it("compares gains, so paying in £100 doesn't look like a profit", () => {
  assert.match(changeLine("evening", account, snapshots, "2026-12-30")!, /Today: <b>\+£20\.00/);
  assert.match(changeLine("morning", account, snapshots, "2026-12-30")!, /Since yesterday: <b>\+£0\.00/);
  assert.match(changeLine("morning", account, snapshots, "2027-01-02")!, /Since Wed,? 30 Dec/);
  assert.equal(changeLine("morning", account, [], "2026-12-30"), null);
});

it("says whether a move is final, still going or from another day", () => {
  assert.equal(moveText("MSFT", moves, evening), "−1.2% so far today");
  assert.equal(moveText("VWRP.L", moves, evening), "+0.5% today");
  assert.match(moveText("MSFT", moves, new Date("2026-12-31T07:00:00Z")), /on Wed,? 30 Dec/);
  assert.match(summaryMessage({ account, snapshots, moves, dips: [] }, evening), /S&amp;P 500 \(US\): change not available/);
});

it("adds up a company held directly and through a fund", () => {
  const lines = concentration(account, ["MSFT"], { VWRP: [{ name: "Microsoft", symbol: "MSFT", weightPct: 4 }] }).join("\n");
  assert.match(lines, /10\.0% of the account \(£700\.00\).*lose £280\.00/);
  assert.match(lines, /MSFT: 10\.0% held directly plus about 3\.6% inside funds = about 13\.6%/);
  assert.deepEqual(concentration(account, [], {}), []);
});

it("shows dips with a signal looking better, never one looking worse", () => {
  const dips = [dip("AAA", "buy", "buy", "both-buy"), dip("BBB", "buy", "sell", "mixed"), dip("CCC", "neutral", "neutral", "mixed"), dip("DDD", "neutral", "buy", "mixed"), dip("EEE", "sell", "sell", "both-sell")];
  assert.deepEqual(topDips(dips).map((d) => d.row.ticker), ["AAA", "DDD"]);
  const [text] = reviewMessages("evening", { account, snapshots, moves, dips, movers: [], review: null }, evening);
  assert.match(text, /Evening check/);
  assert.match(text, /figures only/);
  assert.match(text, /Both signals looking worse: EEE/);
  assert.match(text, /not financial advice/);
});

it("splits a review that is too long for one Telegram message", () => {
  const point = { title: "T", detail: "x".repeat(400) };
  const review = { whatChanged: "x".repeat(400), dipNote: "y".repeat(400), standsOut: Array(4).fill(point), consider: Array(4).fill(point) };
  const parts = reviewMessages("morning", { account, snapshots, moves, dips: [], movers: [], review }, evening);
  assert.equal(parts.length, 2);
  assert.ok(parts.every((p) => plain(p).length < 4000 && /not financial advice/.test(p)));
});

it("picks the slot from UK time", () => {
  assert.deepEqual(["2026-12-30T07:10Z", "2026-07-01T11:05Z", "2026-12-30T19:10Z"].map((t) => slotFor(new Date(t))), ["morning", "midday", "evening"]);
});
