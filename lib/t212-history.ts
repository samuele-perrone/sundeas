import type { SupabaseClient } from "@supabase/supabase-js";
import { getAccountSummary, getDividends, getOrders, getPortfolio, getTransactions, displayTicker, type T212Order, type T212Position, type T212Summary } from "./t212";
import { positionCurrency, toGbp, type Rates } from "./t212-convert";
import { exchangeFor } from "./market-hours";
import { gbpRate } from "./t212-sync";

/** The user's Trading 212 account, read live: what they hold, what they've traded and how it's going. All in GBP. */

export interface Trade { date: string; ticker: string; name: string; side: "BUY" | "SELL"; quantity: number; price: number; currency: string; amount: number; realised: number | null }
export interface TickerRecord { ticker: string; name: string; bought: number; sold: number; realised: number; trades: number; first: string; last: string }
export interface HoldingNow { ticker: string; symbol: string | null; // Yahoo Finance symbol, when the exchange is known
  name: string; value: number; gain: number; gainPct: number | null; since: string; boughtAt: string; priceNow: string }
export interface Account {
  totalValue: number;
  cash: number;
  netDeposits: number;
  gain: number; // everything: open + closed positions, dividends, fees
  gainPct: number | null;
  realised: number;
  unrealised: number;
  dividends: number;
  firstDeposit: string | null;
  holdings: HoldingNow[];
  trades: Trade[]; // newest first
  byTicker: TickerRecord[];
}

/** Money paid in minus money taken out. */
export const netDeposits = (tx: { type: string; amount: number }[]) =>
  tx.reduce((s, t) => s + (/WITHDRAW/i.test(t.type) ? -Math.abs(t.amount) : t.amount), 0);

/** Filled orders only; cancelled ones never moved money. */
export function toTrades(orders: T212Order[]): Trade[] {
  return orders
    .filter((o) => o.fill?.type === "TRADE" && o.fill.walletImpact)
    .map(({ order, fill }) => ({
      date: fill!.filledAt,
      ticker: displayTicker(order.ticker),
      name: order.instrument?.name ?? displayTicker(order.ticker),
      side: order.side,
      quantity: Math.abs(fill!.quantity),
      price: fill!.price,
      currency: order.instrument?.currency ?? "",
      amount: Math.abs(fill!.walletImpact!.netValue),
      realised: fill!.walletImpact!.realisedProfitLoss ?? null,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function recordByTicker(trades: Trade[]): TickerRecord[] {
  const by = new Map<string, TickerRecord>();
  for (const t of trades) {
    const r = by.get(t.ticker) ?? { ticker: t.ticker, name: t.name, bought: 0, sold: 0, realised: 0, trades: 0, first: t.date, last: t.date };
    if (t.side === "BUY") r.bought += t.amount;
    else r.sold += t.amount;
    r.realised += t.realised ?? 0;
    r.trades++;
    if (t.date < r.first) r.first = t.date;
    if (t.date > r.last) r.last = t.date;
    by.set(t.ticker, r);
  }
  return [...by.values()].sort((a, b) => b.last.localeCompare(a.last));
}

export function buildAccount(
  summary: T212Summary,
  positions: T212Position[],
  orders: T212Order[],
  transactions: { type: string; amount: number; dateTime: string }[],
  dividends: { amount: number }[],
  rates: Rates
): Account {
  const trades = toTrades(orders);
  const deposited = netDeposits(transactions);
  const gain = summary.totalValue - deposited;
  const currencies = currenciesOf(orders);
  return {
    totalValue: summary.totalValue,
    cash: summary.cash.availableToTrade,
    netDeposits: deposited,
    gain,
    gainPct: deposited > 0 ? (gain / deposited) * 100 : null,
    realised: summary.investments.realizedProfitLoss,
    unrealised: summary.investments.unrealizedProfitLoss,
    dividends: dividends.reduce((s, d) => s + d.amount, 0),
    firstDeposit: transactions.map((t) => t.dateTime).sort()[0] ?? null,
    holdings: positions
      .map((p) => {
        const currency = positionCurrency(p.ticker, currencies) ?? "GBP";
        const value = (toGbp(p, currency, rates)?.current ?? 0) * p.quantity;
        const cost = value - p.ppl; // Trading 212's own gain figure, which includes exchange-rate moves
        const ticker = displayTicker(p.ticker);
        return {
          ticker,
          symbol: { LSE: `${ticker}.L`, US: ticker, none: null }[exchangeFor(p.ticker)?.id ?? "none"],
          name: trades.find((t) => t.ticker === ticker)?.name ?? ticker,
          value,
          gain: p.ppl,
          gainPct: cost > 0 ? (p.ppl / cost) * 100 : null,
          since: p.initialFillDate,
          boughtAt: `${p.averagePrice.toFixed(2)} ${currency}`,
          priceNow: `${p.currentPrice.toFixed(2)} ${currency}`,
        };
      })
      .sort((a, b) => b.value - a.value),
    trades,
    byTicker: recordByTicker(trades),
  };
}

const currenciesOf = (orders: T212Order[]): Record<string, string> =>
  Object.fromEntries(orders.filter((o) => o.order.instrument?.currency).map((o) => [o.order.ticker, o.order.instrument!.currency]));

type Keys = { t212_api_key: string; t212_api_secret?: string | null };

export async function loadAccount({ t212_api_key: key, t212_api_secret }: Keys): Promise<Account> {
  const secret = t212_api_secret ?? undefined;
  const [summary, positions, orders, transactions, dividends] = await Promise.all([
    getAccountSummary(key, secret), getPortfolio(key, secret), getOrders(key, secret), getTransactions(key, secret), getDividends(key, secret),
  ]);
  const currencies = currenciesOf(orders);
  const rates: Rates = { GBP: 1, GBX: 0.01 };
  for (const c of new Set(positions.map((p) => positionCurrency(p.ticker, currencies)))) {
    if (!c || c in rates) continue;
    // If the live rate is unavailable, the user's latest trade in that currency is close enough for a display value.
    const lastFill = orders.find((o) => o.order.instrument?.currency === c && o.fill?.walletImpact?.fxRate)?.fill;
    rates[c] = await gbpRate(c).catch((err) => {
      if (!lastFill) throw err;
      return 1 / lastFill.walletImpact!.fxRate;
    });
  }
  return buildAccount(summary, positions, orders, transactions, dividends, rates);
}

/** One value per day, so progress can be shown over time (Trading 212 has no value history). */
export async function saveSnapshot(admin: SupabaseClient, portfolio: Keys & { id: string }): Promise<void> {
  const secret = portfolio.t212_api_secret ?? undefined;
  const [summary, transactions] = await Promise.all([getAccountSummary(portfolio.t212_api_key, secret), getTransactions(portfolio.t212_api_key, secret)]);
  const { error } = await admin.from("portfolio_snapshots").upsert({
    portfolio_id: portfolio.id,
    taken_on: new Date().toISOString().slice(0, 10),
    total_value: summary.totalValue,
    cash: summary.cash.availableToTrade,
    net_deposits: netDeposits(transactions),
  });
  if (error) throw new Error(`Saving snapshot: ${error.message}`);
}
