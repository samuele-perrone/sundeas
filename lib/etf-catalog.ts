/**
 * UK-listed ETFs the AI may name as an example in "Ideas to research".
 * The model can only pick from this list (anything else is dropped), so it can't invent tickers.
 * Broad, low-cost, widely available funds — one per gap the briefing typically identifies.
 * `news`: regex alternatives matched (whole words, case-insensitive) against general market headlines.
 */
export const ETF_CATALOG: Record<string, { name: string; covers: string; news: string }> = {
  VWRP: { name: "Vanguard FTSE All-World (Acc)", covers: "Global equities: large and mid caps across developed and emerging markets, including the UK, weighted by market cap (so mostly US)", news: String.raw`global (stocks|equities|markets)|world stocks|wall street|stock market` },
  VUAG: { name: "Vanguard S&P 500 (Acc)", covers: "US large caps", news: String.raw`s&p 500|wall street|us stocks` },
  EQQQ: { name: "Invesco EQQQ Nasdaq-100", covers: "US large-cap tech", news: String.raw`nasdaq|tech stocks|big tech` },
  VERG: { name: "Vanguard FTSE Developed Europe ex UK (Acc)", covers: "European equities", news: String.raw`europe|european|stoxx|ecb|euro ?zone` },
  VUKG: { name: "Vanguard FTSE 100 (Acc)", covers: "UK large caps", news: String.raw`ftse( 100)?|uk stocks|bank of england|boe|britain|british|uk economy` },
  VMIG: { name: "Vanguard FTSE 250 (Acc)", covers: "UK mid caps", news: String.raw`ftse 250|mid-?caps?|bank of england|boe|uk economy` },
  VFEG: { name: "Vanguard FTSE Emerging Markets (Acc)", covers: "Emerging-market equities", news: String.raw`emerging markets?|china|chinese|india|brazil|taiwan|korea` },
  WSML: { name: "iShares MSCI World Small Cap (Acc)", covers: "Global small caps", news: String.raw`small-?caps?|russell 2000` },
  IWFV: { name: "iShares Edge MSCI World Value Factor", covers: "Global value stocks", news: String.raw`value stocks|banks|energy stocks` },
  VHYG: { name: "Vanguard FTSE All-World High Dividend Yield (Acc)", covers: "Global dividend payers", news: String.raw`dividends?` },
  IWDP: { name: "iShares Developed Markets Property Yield", covers: "Listed property / REITs", news: String.raw`reits?|real estate|property|housing` },
  VAGP: { name: "Vanguard Global Aggregate Bond GBP Hedged (Acc)", covers: "Global bonds, GBP-hedged", news: String.raw`bonds?|treasur(y|ies)|yields?|fed|rate cuts?|central banks?|ecb|bank of england` },
  IGLT: { name: "iShares Core UK Gilts", covers: "UK government bonds", news: String.raw`gilts?|bank of england|boe|uk inflation|uk rates` },
  SGLN: { name: "iShares Physical Gold", covers: "Gold", news: String.raw`gold` },
};

/** Catalog lines for the prompt, e.g. "VAGP — Vanguard Global Aggregate Bond… (Global bonds, GBP-hedged)". */
export function catalogForPrompt(exclude: Set<string>): string {
  return Object.entries(ETF_CATALOG)
    .filter(([t]) => !exclude.has(t))
    .map(([t, e]) => `${t} — ${e.name} (${e.covers})`)
    .join("\n");
}

/** "VWRPl" (T212 London) / "VWRP.L" → "VWRP", so held funds can be excluded. */
export function baseTicker(ticker: string): string {
  return ticker.replace(/\.L(ON)?$/i, "").replace(/^([A-Z0-9]+)l$/, "$1").toUpperCase();
}
