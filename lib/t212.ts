const BASE = 'https://live.trading212.com/api/v0'

export interface T212Position {
  ticker: string
  quantity: number
  averagePrice: number
  currentPrice: number
  ppl: number
  fxPpl: number | null
  initialFillDate: string
  maxBuy: number
  maxSell: number
}

export interface T212Cash {
  free: number
  invested: number
  ppl: number
  result: number
  total: number
  pieCash: number
}

function authHeader(apiKey: string, apiSecret?: string): string {
  if (apiSecret) {
    return `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`
  }
  return apiKey
}

async function t212Fetch<T>(apiKey: string, path: string, retries = 3, apiSecret?: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: authHeader(apiKey, apiSecret) },
    next: { revalidate: 0 },
  })
  if (res.status === 429 && retries > 0) {
    // Trading 212 says when the limit resets (unix seconds); its limits last up to a minute.
    const reset = Number(res.headers.get('x-ratelimit-reset'))
    const wait = Number(res.headers.get('retry-after')) || (reset ? reset - Date.now() / 1000 + 1 : 5)
    const retryAfter = Math.min(60, Math.max(1, wait))
    await new Promise((r) => setTimeout(r, retryAfter * 1000))
    return t212Fetch<T>(apiKey, path, retries - 1, apiSecret)
  }
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`T212 ${res.status}: ${text}`)
  }
  return res.json()
}

export function validateKey(apiKey: string, apiSecret?: string) {
  return t212Fetch<T212Position[]>(apiKey, '/equity/portfolio', 3, apiSecret)
}

export function getPortfolio(apiKey: string, apiSecret?: string) {
  return t212Fetch<T212Position[]>(apiKey, '/equity/portfolio', 3, apiSecret)
}

export function getCash(apiKey: string, apiSecret?: string) {
  return t212Fetch<T212Cash>(apiKey, '/equity/account/cash', 3, apiSecret)
}

export interface T212Summary {
  totalValue: number
  cash: { availableToTrade: number }
  investments: { currentValue: number; totalCost: number; realizedProfitLoss: number; unrealizedProfitLoss: number }
}

export interface T212Order {
  order: { ticker: string; side: 'BUY' | 'SELL'; status: string; createdAt: string; instrument?: { name: string; currency: string } }
  fill?: {
    quantity: number // negative for sells
    price: number // in the instrument's currency
    type: string
    filledAt: string
    walletImpact?: { netValue: number; realisedProfitLoss?: number; fxRate: number } // in the account's currency
  }
}

export function getAccountSummary(apiKey: string, apiSecret?: string) {
  return t212Fetch<T212Summary>(apiKey, '/equity/account/summary', 3, apiSecret)
}

/** Every page of a history endpoint (50 per page, 20 requests a minute; stops at 1,000 items). */
async function allPages<T>(apiKey: string, path: string, apiSecret?: string): Promise<T[]> {
  const items: T[] = []
  let query: string | null = 'limit=50'
  for (let page = 0; query && page < 20; page++) {
    const res: { items: T[]; nextPagePath: string | null } = await t212Fetch(apiKey, `${path}?${query}`, 3, apiSecret)
    items.push(...res.items)
    query = res.nextPagePath?.replace(/^.*\?/, '') ?? null
  }
  return items
}

export const getOrders = (apiKey: string, apiSecret?: string) => allPages<T212Order>(apiKey, '/equity/history/orders', apiSecret)
export const getDividends = (apiKey: string, apiSecret?: string) => allPages<{ amount: number }>(apiKey, '/equity/history/dividends', apiSecret)
export const getTransactions = (apiKey: string, apiSecret?: string) =>
  allPages<{ type: string; amount: number; dateTime: string }>(apiKey, '/equity/history/transactions', apiSecret)

/** Currency code ("USD", "GBP", "GBX" = pence) for the given tickers, from T212's instrument list. */
export async function getInstrumentCurrencies(apiKey: string, apiSecret: string | undefined, tickers: string[]) {
  const list = await t212Fetch<{ ticker: string; currencyCode: string }[]>(apiKey, '/equity/metadata/instruments', 0, apiSecret)
  const wanted = new Set(tickers)
  return Object.fromEntries(list.filter((i) => wanted.has(i.ticker)).map((i) => [i.ticker, i.currencyCode]))
}

/** "VWRP_EQ" → "VWRP", "AAPL_US_EQ" → "AAPL" */
export function tickerDisplay(ticker: string) {
  return ticker.split('_')[0]
}

/** For showing to people: also drops T212's lower-case "l" London marker ("VWRPl" → "VWRP").
 *  Keep tickerDisplay() for data keys — market-data uses the "l" to know the listing. */
export function displayTicker(ticker: string) {
  return tickerDisplay(ticker).replace(/^([A-Z0-9.]+)l$/, '$1')
}
