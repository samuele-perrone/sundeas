/**
 * UK-listed ETFs the AI may name as an example in "Ideas to research".
 * The model can only pick from this list (anything else is dropped), so it can't invent tickers.
 * Broad, low-cost, widely available funds — one per gap the briefing typically identifies.
 */
export const ETF_CATALOG: Record<string, { name: string; covers: string }> = {
  VWRP: { name: "Vanguard FTSE All-World (Acc)", covers: "Global equities, developed + emerging" },
  VUAG: { name: "Vanguard S&P 500 (Acc)", covers: "US large caps" },
  EQQQ: { name: "Invesco EQQQ Nasdaq-100", covers: "US large-cap tech" },
  VERG: { name: "Vanguard FTSE Developed Europe ex UK (Acc)", covers: "European equities" },
  VUKG: { name: "Vanguard FTSE 100 (Acc)", covers: "UK large caps" },
  VMIG: { name: "Vanguard FTSE 250 (Acc)", covers: "UK mid caps" },
  VFEG: { name: "Vanguard FTSE Emerging Markets (Acc)", covers: "Emerging-market equities" },
  WSML: { name: "iShares MSCI World Small Cap (Acc)", covers: "Global small caps" },
  IWFV: { name: "iShares Edge MSCI World Value Factor", covers: "Global value stocks" },
  VHYG: { name: "Vanguard FTSE All-World High Dividend Yield (Acc)", covers: "Global dividend payers" },
  IWDP: { name: "iShares Developed Markets Property Yield", covers: "Listed property / REITs" },
  VAGP: { name: "Vanguard Global Aggregate Bond GBP Hedged (Acc)", covers: "Global bonds, GBP-hedged" },
  IGLT: { name: "iShares Core UK Gilts", covers: "UK government bonds" },
  SGLN: { name: "iShares Physical Gold", covers: "Gold" },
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
