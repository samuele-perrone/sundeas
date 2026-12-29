import assert from "node:assert/strict";
import { it } from "node:test";
import { buildAccount, netDeposits } from "./t212-history";
import type { T212Order, T212Position } from "./t212";

const order = (ticker: string, side: "BUY" | "SELL", quantity: number, netValue: number, at: string, realisedProfitLoss?: number): T212Order => ({
  order: { ticker, side, status: "FILLED", createdAt: at, instrument: { name: ticker, currency: "USD" } },
  fill: { quantity, price: 100, type: "TRADE", filledAt: at, walletImpact: { netValue, realisedProfitLoss, fxRate: 1.25 } },
});

it("takes withdrawals off deposits whatever their sign", () => {
  assert.equal(netDeposits([{ type: "DEPOSIT", amount: 1000 }, { type: "WITHDRAW", amount: -200 }, { type: "WITHDRAW", amount: 100 }]), 700);
});

it("works out the overall gain, ignores cancelled orders and keeps closed positions' results", () => {
  const cancelled: T212Order = { order: { ticker: "X_US_EQ", side: "BUY", status: "CANCELLED", createdAt: "2026-01-03" } };
  const a = buildAccount(
    { totalValue: 1150, cash: { availableToTrade: 350 }, investments: { currentValue: 800, totalCost: 750, realizedProfitLoss: 100, unrealizedProfitLoss: 50 } },
    [{ ticker: "MSFT_US_EQ", quantity: 10, averagePrice: 95, currentPrice: 100, ppl: 50, initialFillDate: "2026-02-01" } as T212Position],
    [order("ANT_US_EQ", "BUY", 5, 400, "2026-01-01"), order("ANT_US_EQ", "SELL", -5, 500, "2026-01-20", 100), order("MSFT_US_EQ", "BUY", 10, 750, "2026-02-01"), cancelled],
    [{ type: "DEPOSIT", amount: 1000, dateTime: "2026-01-01" }],
    [],
    { GBP: 1, USD: 0.8 }
  );
  assert.equal(a.gain, 150);
  assert.equal(a.gainPct, 15);
  assert.equal(a.trades.length, 3);
  assert.equal(a.trades[0].ticker, "MSFT");
  assert.equal(a.byTicker.find((t) => t.ticker === "ANT")!.realised, 100);
  assert.equal(a.holdings[0].value, 800);
  assert.ok(Math.abs(a.holdings[0].gainPct! - 6.667) < 0.01);
});
