import { UNIVERSE } from "./research/dip-scan";
import { fetchEtfHoldings } from "./alphavantage";
import { fetchCompanyNews } from "./finnhub";
import type { NewsArticle } from "./market-data";

/**
 * No free API lists the holdings of London-listed ETFs, so each one maps to a US-listed
 * fund tracking (nearly) the same index, whose holdings Alpha Vantage's ETF_PROFILE does return.
 * Weights are therefore approximate ("≈"). Add a line here to support another ETF.
 */
const US_TWIN: Record<string, string> = {
  // FTSE All-World ≈ FTSE Global All Cap
  VWRP: "VT",
  VWRL: "VT",
  VWRA: "VT",
  // S&P 500
  VUSA: "VOO",
  VUAG: "VOO",
  CSPX: "VOO",
  SPXP: "VOO",
  // Nasdaq-100
  EQQQ: "QQQ",
  CNDX: "QQQ",
  // MSCI World
  SWDA: "URTH",
  IWDA: "URTH",
  // Approximate US stand-ins (same style, US-only holdings) — used for news on their largest companies
  VHYG: "VYM", // dividend payers
  IWFV: "VTV", // value
  WSML: "VB", // small caps
  IWDP: "VNQ", // property / REITs
};

/** US-listed ETFs held directly: their own holdings are available. */
const US_ETFS = new Set(["VT", "VOO", "SPY", "IVV", "VTI", "QQQ", "URTH"]);

export function isKnownLondonEtf(base: string): boolean {
  return base in US_TWIN;
}

function holdingsSourceFor(base: string): string | null {
  return US_TWIN[base] ?? (US_ETFS.has(base) ? base : null);
}

/** Clean names for well-known tickers (the data's descriptions can be "N/A" or "JPMORGAN CHASE &"). */
const KNOWN_NAMES: Record<string, string> = {
  ...UNIVERSE,
  "BRK.B": "Berkshire Hathaway", PG: "Procter & Gamble", ABBV: "AbbVie", MRK: "Merck", WFC: "Wells Fargo",
  META: "Meta", PLTR: "Palantir", LLY: "Eli Lilly", COST: "Costco", HD: "Home Depot", KO: "Coca-Cola",
  UNH: "UnitedHealth", JPM: "JPMorgan", BAC: "Bank of America", CSCO: "Cisco", PEP: "PepsiCo", IBM: "IBM",
};

/** "ALPHABET INC CLASS C" → "Alphabet"; "NVIDIA CORP" → "Nvidia". */
function companyName(description: string, symbol?: string): string {
  if (symbol && KNOWN_NAMES[symbol]) return KNOWN_NAMES[symbol];
  if (/^n\/?a$/i.test(description.trim())) return symbol ?? description;
  const core = description
    .replace(/\bCLASS\s+[A-Z]\b.*$/i, "")
    .replace(/\.com\b/i, "")
    .replace(/\b(INC|CORP|CORPORATION|CO|LTD|PLC|HOLDINGS?|GROUP|COMPANY|N\.?V|S\.?A|AG|SE)\b\.?/gi, "")
    .replace(/\s*(&|\band\b)\s*$/i, "")
    .replace(/[.,]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return core.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()) || description;
}

/** Names headlines commonly use instead of the listed company name. */
const ALIASES: Record<string, string[]> = {
  Alphabet: ["Google"],
  Meta: ["Facebook", "Instagram", "WhatsApp"],
  "Berkshire Hathaway": ["Buffett"],
};

const TOP_COMPANIES = 5;
const ARTICLES_PER_COMPANY = 2;

export interface FundCompany {
  name: string;
  symbol: string;
  weightPct: number;
}

// One Alpha Vantage call per fund per hour, however many features ask (news, market movers, ...).
const holdingsMemo = new Map<string, { at: number; list: Promise<FundCompany[]> }>();

/**
 * A fund's largest companies with approximate weights (share classes merged, e.g. GOOGL + GOOG),
 * largest first, or null if the ticker isn't a supported fund. Weights come from the US twin fund,
 * so they're close to, not exactly, the London fund's.
 */
export async function getFundCompanies(base: string, limit = 30): Promise<FundCompany[] | null> {
  const source = holdingsSourceFor(base);
  if (!source) return null;
  let entry = holdingsMemo.get(source);
  if (!entry || Date.now() - entry.at > 3600_000) {
    const list = fetchEtfHoldings(source).then((holdings) => {
      const companies = new Map<string, FundCompany>();
      for (const h of holdings) {
        const name = companyName(h.name, h.symbol.replace("-", "."));
        const existing = companies.get(name);
        if (existing) existing.weightPct += h.weightPct;
        else companies.set(name, { name, symbol: h.symbol.replace("-", "."), weightPct: h.weightPct });
      }
      return [...companies.values()].sort((a, b) => b.weightPct - a.weightPct);
    });
    entry = { at: Date.now(), list };
    holdingsMemo.set(source, entry);
    list.then((l) => l.length === 0 && holdingsMemo.delete(source)); // don't keep a failed lookup
  }
  return (await entry.list).slice(0, limit);
}

/**
 * News about an ETF's largest underlying companies, each tagged with its approximate weight,
 * or null if the ticker isn't a supported ETF. Finnhub's free news only covers US companies,
 * so non-US constituents are skipped.
 */
export async function getConstituentNews(
  base: string,
  from: string,
  to: string
): Promise<NewsArticle[] | null> {
  const all = await getFundCompanies(base, 1000);
  if (!all) return null;

  const top = all
    .filter((c) => /^[A-Z]{1,5}(\.[A-Z])?$/.test(c.symbol))
    .slice(0, TOP_COMPANIES)
    .map((c) => [c.name, c] as const);

  // Finnhub's per-company feed includes stories that merely mention the company in passing,
  // so keep only headlines that name it — no story beats a misleading one.
  const seenUrls = new Set<string>();
  const perCompany: NewsArticle[][] = [];
  for (const [name, { symbol, weightPct }] of top) {
    const keywords = [name.split(" ")[0], symbol.split(".")[0], ...(ALIASES[name] ?? [])].map((k) => k.toLowerCase());
    const articles = await fetchCompanyNews(symbol, from, to);
    perCompany.push(
      articles
        .filter((a) => {
          if (!a.headline || seenUrls.has(a.url)) return false;
          const text = a.headline.toLowerCase();
          if (!keywords.some((k) => new RegExp(`\\b${k}\\b`).test(text))) return false;
          seenUrls.add(a.url);
          return true;
        })
        .slice(0, ARTICLES_PER_COMPANY)
        .map((a) => ({ ...a, about: `${name} ≈${weightPct.toFixed(1)}% of fund` }))
    );
  }

  // Interleave so the biggest companies' top stories come first.
  const news: NewsArticle[] = [];
  for (let i = 0; i < ARTICLES_PER_COMPANY; i++) {
    for (const list of perCompany) if (list[i]) news.push(list[i]);
  }
  return news;
}
