/**
 * "Is this dip worth buying?": the plain-English checklist behind the Charts page.
 *
 * The idea: a price that has dropped can be an opportunity, but only with confirmation that
 * it's likely to recover: it has stopped falling, the news is good, the business is still
 * growing, and the pros (analysts, insiders) agree. Without that, a cheap-looking price can keep
 * falling (a "falling knife"). Deterministic and unit-tested; the AI only judges the news tone.
 * Confirmation improves the odds; it never makes a rise certain.
 */

export type CheckStatus = "pass" | "fail" | "warn" | "unknown";

export interface DipInputs {
  price: number;
  dayChangePct: number | null;
  high: number; // 52-week high (or the highest in the available history for funds)
  highLabel: string; // "52-week high" | "100-day high"
  low: number; // matching low
  return5d: number | null;
  revenueGrowthYoY: number | null; // null for funds / unknown
  analysts: { buy: number; hold: number; sell: number } | null;
  insiderMspr3m: number | null; // >0 net buying, <0 net selling
  newsTone: "positive" | "negative" | "mixed" | "none" | null; // null = not checked yet
  earningsInDays: number | null;
  chartTurnedUp: boolean; // e.g. broke above its downtrend line, MACD turned up, new 20-day high
  chartBrokeDown: boolean; // e.g. broke its uptrend line or support, new 20-day low
  isFund: boolean;
}

export interface Check {
  id: "dip" | "stopped" | "news" | "growing" | "pros";
  question: string;
  status: CheckStatus;
  answer: string;
}

export type DipVerdict = "confirmed" | "wait" | "avoid" | "not-a-dip";

export interface DipResult {
  verdict: DipVerdict;
  title: string;
  explanation: string;
  drawdownPct: number;
  checks: Check[];
  redFlags: string[];
}

export const DIP_THRESHOLD = 15; // % below the high before we call it a dip

const p1 = (n: number) => `${Math.abs(n).toFixed(1)}%`;

export function dipCheck(i: DipInputs): DipResult {
  const drawdownPct = ((i.high - i.price) / i.high) * 100;
  const isDip = drawdownPct >= DIP_THRESHOLD;
  const newLow = i.price <= i.low * 1.01;
  const bounced = (i.return5d != null && i.return5d > 0) || (i.dayChangePct != null && i.dayChangePct >= 3) || i.chartTurnedUp;
  const stopped = bounced && !newLow && !i.chartBrokeDown;

  const checks: Check[] = [];
  checks.push({
    id: "dip",
    question: "Has the price dropped a lot?",
    status: isDip ? "pass" : "fail",
    answer: `${isDip ? "Yes" : "Not really"}: ${p1(drawdownPct)} below its ${i.highLabel} of ${i.high.toFixed(2)}.`,
  });

  const moves: string[] = [];
  if (i.dayChangePct != null) moves.push(`${i.dayChangePct >= 0 ? "up" : "down"} ${p1(i.dayChangePct)} today`);
  if (i.return5d != null) moves.push(`${i.return5d >= 0 ? "up" : "down"} ${p1(i.return5d)} over 5 days`);
  checks.push({
    id: "stopped",
    question: "Has it stopped falling?",
    status: stopped ? "pass" : newLow || i.chartBrokeDown ? "fail" : "warn",
    answer: newLow
      ? `No: it's at a new low (${i.highLabel.replace("high", "low")} ${i.low.toFixed(2)}), ${moves.join(", ")}.`
      : i.chartBrokeDown
        ? `No: the chart shows it breaking down (below a support or trend line); ${moves.join(", ")}.`
        : stopped
          ? `Showing signs of turning: ${moves.join(", ")}${i.chartTurnedUp ? ", and the chart has turned up" : ""}.`
          : `Not yet clear: ${moves.join(", ") || "no recent move data"}.`,
  });

  checks.push({
    id: "news",
    question: "Is there good news behind it?",
    status: i.newsTone == null ? "unknown" : i.newsTone === "positive" ? "pass" : i.newsTone === "negative" ? "fail" : "warn",
    answer:
      i.newsTone == null
        ? "Not checked yet."
        : i.newsTone === "positive"
          ? "Yes: recent news is mostly positive (see below)."
          : i.newsTone === "negative"
            ? "No: recent news is mostly negative (see below)."
            : i.newsTone === "none"
              ? "No recent company news found."
              : "Mixed: some good, some bad (see below).",
  });

  if (!i.isFund) {
    checks.push({
      id: "growing",
      question: "Is the business still growing?",
      status: i.revenueGrowthYoY == null ? "unknown" : i.revenueGrowthYoY > 0 ? "pass" : "fail",
      answer:
        i.revenueGrowthYoY == null
          ? "No revenue figures available."
          : i.revenueGrowthYoY > 0
            ? `Yes: revenue up ${p1(i.revenueGrowthYoY)} on a year ago, so the drop isn't from a shrinking business.`
            : `No: revenue down ${p1(i.revenueGrowthYoY)} on a year ago.`,
    });
  }

  if (i.analysts || i.insiderMspr3m != null) {
    const total = i.analysts ? i.analysts.buy + i.analysts.hold + i.analysts.sell : 0;
    const buyShare = total ? i.analysts!.buy / total : null;
    const parts: string[] = [];
    if (buyShare != null) parts.push(`${i.analysts!.buy} of ${total} analysts rate it a buy`);
    if (i.insiderMspr3m != null) parts.push(i.insiderMspr3m > 0 ? "insiders have been net buyers lately" : "insiders have been net sellers lately");
    checks.push({
      id: "pros",
      question: "Do the professionals agree?",
      status: buyShare == null ? "unknown" : buyShare >= 0.6 ? "pass" : buyShare < 0.4 ? "fail" : "warn",
      answer: parts.join("; ") + ".",
    });
  }

  const redFlags: string[] = [];
  if (newLow) redFlags.push("Making new lows: no sign yet of where the fall stops.");
  if (i.chartBrokeDown) redFlags.push("The chart broke below a support or trend line.");
  if (i.newsTone === "negative") redFlags.push("Recent news is mostly negative.");
  if (i.revenueGrowthYoY != null && i.revenueGrowthYoY < 0) redFlags.push("Revenue is shrinking.");
  if (i.earningsInDays != null && i.earningsInDays >= 0 && i.earningsInDays <= 7)
    redFlags.push(`Earnings ${i.earningsInDays === 0 ? "today" : `in ${i.earningsInDays} day${i.earningsInDays > 1 ? "s" : ""}`}: results can swing the price sharply either way; many investors wait until after.`);

  const good = (id: Check["id"]) => checks.find((c) => c.id === id)?.status === "pass";
  const missing = checks.filter((c) => c.id !== "dip" && c.status !== "pass").map((c) => c.question.replace("?", "").toLowerCase());

  let verdict: DipVerdict;
  let title: string;
  let explanation: string;
  if (!isDip) {
    verdict = "not-a-dip";
    title = "Not a dip";
    explanation = `It's only ${p1(drawdownPct)} below its ${i.highLabel}, so this isn't a buy-the-dip situation.`;
  } else if ((newLow || i.chartBrokeDown) && i.newsTone !== "positive") {
    verdict = "avoid";
    title = "Falling knife: avoid for now";
    explanation = `It's ${p1(drawdownPct)} below its high but still falling, with nothing yet confirming a turn. Prices like this can keep dropping; wait for it to stop making new lows and for good news.`;
  } else if (stopped && good("news") && (i.isFund || good("growing")) && i.newsTone != null) {
    verdict = "confirmed";
    title = "Dip with confirmation";
    explanation = `It's ${p1(drawdownPct)} below its high, it has started to turn, the news is good${i.isFund ? "" : " and the business is growing"}. That's the set-up you're looking for, though nothing makes a rise certain.`;
  } else {
    verdict = "wait";
    title = "Dip: wait for confirmation";
    explanation = `It's ${p1(drawdownPct)} below its high, but it's still missing: ${missing.join(", ")}.`;
  }
  return { verdict, title, explanation, drawdownPct, checks, redFlags };
}
