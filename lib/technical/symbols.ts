import { exchangeFor } from "../market-hours";
import { displayTicker } from "../t212";

/**
 * Ticker as stored (T212 "VWRPl_EQ" / "ANT_US_EQ", catalog "VAGP", typed "MU") →
 * the display name and the Alpha Vantage symbol ("VWRP.LON", "ANT", "MU").
 */
export function chartSymbol(ticker: string): { display: string; av: string } {
  const display = displayTicker(ticker).replace(/\.L(ON)?$/i, "").toUpperCase();
  const ex = exchangeFor(ticker);
  return { display, av: ex?.id === "LSE" ? `${display}.LON` : display };
}
