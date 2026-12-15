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

/** "ALPHABET INC CLASS C" → "Alphabet"; "NVIDIA CORP" → "Nvidia". */
function companyName(description: string): string {
  const core = description
    .replace(/\bCLASS\s+[A-Z]\b.*$/i, "")
    .replace(/\.com\b/i, "")
    .replace(/\b(INC|CORP|CORPORATION|CO|LTD|PLC|HOLDINGS?|GROUP|COMPANY|N\.?V|S\.?A|AG|SE)\b\.?/gi, "")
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
  const source = holdingsSourceFor(base);
  if (!source) return null;

  const holdings = await fetchEtfHoldings(source);

  // Merge share classes (GOOGL + GOOG) into one company, keeping the higher-weight symbol.
  const companies = new Map<string, { symbol: string; weightPct: number }>();
  for (const h of holdings) {
    const name = companyName(h.name);
    const existing = companies.get(name);
    if (existing) existing.weightPct += h.weightPct;
    else companies.set(name, { symbol: h.symbol.replace("-", "."), weightPct: h.weightPct });
  }

  const top = [...companies.entries()]
    .filter(([, c]) => /^[A-Z]{1,5}(\.[A-Z])?$/.test(c.symbol))
    .sort((a, b) => b[1].weightPct - a[1].weightPct)
    .slice(0, TOP_COMPANIES);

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
