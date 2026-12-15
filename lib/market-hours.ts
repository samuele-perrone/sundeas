import { isKnownLondonEtf } from "./etf-constituents";
import { ETF_CATALOG } from "./etf-catalog";

/**
 * Exchange trading hours, shown as "London Stock Exchange · Open now · closes 16:30" in UK time.
 * Regular sessions only (no pre/post-market). Holidays and half days need updating once a year.
 */
export interface Exchange {
  id: "LSE" | "US";
  name: string;
  timeZone: string;
  open: string; // local "HH:MM"
  close: string; // local "HH:MM"
  closed: Set<string>; // local dates "YYYY-MM-DD"
  earlyClose: Record<string, string>; // local date -> close "HH:MM"
}

export const LSE: Exchange = {
  id: "LSE",
  name: "London Stock Exchange",
  timeZone: "Europe/London",
  open: "08:00",
  close: "16:30",
  closed: new Set([
    "2026-12-25", "2026-12-28",
    "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28",
  ]),
  earlyClose: { "2026-12-24": "12:30", "2026-12-31": "12:30", "2027-12-24": "12:30", "2027-12-31": "12:30" },
};

export const US: Exchange = {
  id: "US",
  name: "US market",
  timeZone: "America/New_York",
  open: "09:30",
  close: "16:00",
  closed: new Set([
    "2026-12-25",
    "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05",
    "2027-09-06", "2027-11-25", "2027-12-24",
  ]),
  earlyClose: { "2026-12-24": "13:00", "2027-11-26": "13:00" },
};

const US_LISTED_ETFS = new Set(["VT", "VOO", "SPY", "IVV", "VTI", "QQQ", "URTH", "VYM", "VTV", "VB", "VNQ"]);

/**
 * Where a ticker trades, from the forms it arrives in: T212 "ANT_US_EQ" / "VWRPl_EQ",
 * manual "VWRP.L", or a catalog/known ETF. Unknown bare tickers return null (no line shown)
 * rather than guessing — "BARC" and "ANT" look alike but trade in different countries.
 */
export function exchangeFor(ticker: string): Exchange | null {
  if (/_US(_|$)/.test(ticker)) return US;
  const t = ticker.split("_")[0];
  if (/\.L(ON)?$/i.test(t) || /^[A-Z0-9]+l$/.test(t)) return LSE;
  const base = t.toUpperCase();
  if (ETF_CATALOG[base] || isKnownLondonEtf(base)) return LSE;
  if (US_LISTED_ETFS.has(base)) return US;
  return null;
}

// ---- time-zone helpers (Intl only, no dependencies) ----

function partsIn(date: Date, timeZone: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23",
    }).formatToParts(date).map((x) => [x.type, x.value])
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, weekday: p.weekday as string };
}

/** The instant when the wall clock in `timeZone` shows `date` `time`. */
function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 2; i++) {
    const shown = partsIn(new Date(guess), timeZone);
    const [sy, sm, sd] = shown.date.split("-").map(Number);
    const [sh, smin] = shown.time.split(":").map(Number);
    guess += Date.UTC(y, m - 1, d, hh, mm) - Date.UTC(sy, sm - 1, sd, sh, smin);
  }
  return new Date(guess);
}

function addDays(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function isTradingDay(ex: Exchange, date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow !== 0 && dow !== 6 && !ex.closed.has(date);
}

const ukTime = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

export interface MarketStatus {
  exchange: string;
  open: boolean;
  /** e.g. "closes 16:30", "opens 14:30", "opens tomorrow 08:00", "opens Mon 14:30" (UK time) */
  next: string;
  /** Instant of that next open/close. */
  at: Date;
}

export function marketStatus(ex: Exchange, now: Date = new Date()): MarketStatus {
  const local = partsIn(now, ex.timeZone);
  const close = ex.earlyClose[local.date] ?? ex.close;
  if (isTradingDay(ex, local.date) && local.time >= ex.open && local.time < close) {
    const at = zonedToUtc(local.date, close, ex.timeZone);
    return { exchange: ex.name, open: true, next: `closes ${ukTime(at)}`, at };
  }

  // Next session start: later today if before the open, else the next trading day.
  let day = local.date;
  if (!(isTradingDay(ex, day) && local.time < ex.open)) {
    do day = addDays(day, 1);
    while (!isTradingDay(ex, day));
  }
  const at = zonedToUtc(day, ex.open, ex.timeZone);

  const ukToday = partsIn(now, "Europe/London").date;
  const ukOpenDay = partsIn(at, "Europe/London");
  const when =
    ukOpenDay.date === ukToday ? "" : ukOpenDay.date === addDays(ukToday, 1) ? "tomorrow " : `${ukOpenDay.weekday} `;
  return { exchange: ex.name, open: false, next: `opens ${when}${ukTime(at)}`, at };
}

/** "London Stock Exchange · Open now · closes 16:30" or null when the exchange is unknown. */
export function marketHoursLine(ticker: string, now: Date = new Date()): string | null {
  const ex = exchangeFor(ticker);
  if (!ex) return null;
  const s = marketStatus(ex, now);
  return `${s.exchange} · ${s.open ? "Open now" : "Closed"} · ${s.next}`;
}
