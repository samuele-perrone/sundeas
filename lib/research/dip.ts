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
    answer: `${isDip ? "Yes" : "Not really"}: it's ${p1(drawdownPct)} below its ${i.highLabel} (${i.high.toFixed(2)}).`,
  });

  const moves: string[] = [];
  if (i.dayChangePct != null) moves.push(`${i.dayChangePct >= 0 ? "up" : "down"} ${p1(i.dayChangePct)} today`);
  if (i.return5d != null) moves.push(`${i.return5d >= 0 ? "up" : "down"} ${p1(i.return5d)} over 5 days`);
  checks.push({
    id: "stopped",
    question: "Has it stopped falling?",
    status: stopped ? "pass" : newLow || i.chartBrokeDown ? "fail" : "warn",
    answer: newLow
      ? `No: it's at its ${i.highLabel.replace("high", "low")} and still dropping (${moves.join(", ")}).`
      : i.chartBrokeDown
        ? `No: it just dropped below a price it had been bouncing back from (${moves.join(", ")}).`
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
      question: "Is the company still growing?",
      status: i.revenueGrowthYoY == null ? "unknown" : i.revenueGrowthYoY > 0 ? "pass" : "fail",
      answer:
        i.revenueGrowthYoY == null
          ? "No sales figures available."
          : i.revenueGrowthYoY > 0
            ? `Yes: it's selling ${p1(i.revenueGrowthYoY)} more than a year ago, so the price drop isn't because the business is shrinking.`
            : `No: it's selling ${p1(i.revenueGrowthYoY)} less than a year ago.`,
    });
  }

  if (i.analysts || i.insiderMspr3m != null) {
    const total = i.analysts ? i.analysts.buy + i.analysts.hold + i.analysts.sell : 0;
    const buyShare = total ? i.analysts!.buy / total : null;
    const parts: string[] = [];
    if (buyShare != null) parts.push(`${i.analysts!.buy} of ${total} analysts rate it a buy`);
    if (i.insiderMspr3m != null)
      parts.push(i.insiderMspr3m > 0 ? "the company's own executives have been buying its shares lately" : "the company's own executives have been selling its shares lately");
    checks.push({
      id: "pros",
      question: "Do professional analysts recommend it?",
      status: buyShare == null ? "unknown" : buyShare >= 0.6 ? "pass" : buyShare < 0.4 ? "fail" : "warn",
      answer: parts.join("; ") + ".",
    });
  }

  const redFlags: string[] = [];
  if (newLow) redFlags.push("Hitting new lows: no sign yet of where the fall stops.");
  if (i.chartBrokeDown) redFlags.push("It just dropped below a price it had been bouncing back from, which often means more falls.");
  if (i.newsTone === "negative") redFlags.push("Recent news is mostly negative.");
  if (i.revenueGrowthYoY != null && i.revenueGrowthYoY < 0) redFlags.push("Sales are shrinking.");
  if (i.earningsInDays != null && i.earningsInDays >= 0 && i.earningsInDays <= 7)
    redFlags.push(`Quarterly results ${i.earningsInDays === 0 ? "today" : `in ${i.earningsInDays} day${i.earningsInDays > 1 ? "s" : ""}`}: these often move the price a lot, up or down; many investors wait until after.`);

  const good = (id: Check["id"]) => checks.find((c) => c.id === id)?.status === "pass";
  const missing = checks.filter((c) => c.id !== "dip" && c.status !== "pass").map((c) => c.question.replace("?", "").toLowerCase());

  let verdict: DipVerdict;
  let title: string;
  let explanation: string;
  if (!isDip) {
    verdict = "not-a-dip";
    title = "Not a dip";
    explanation = `It's only ${p1(drawdownPct)} below its ${i.highLabel}, so it hasn't really dropped.`;
  } else if ((newLow || i.chartBrokeDown) && i.newsTone !== "positive") {
    verdict = "avoid";
    title = "Avoid for now: still falling";
    explanation = `It's ${p1(drawdownPct)} cheaper than its high, but it's still dropping with nothing yet pointing to a recovery. Cheap prices can keep getting cheaper (traders call this a "falling knife"); wait until it stops hitting new lows and there's good news.`;
  } else if (stopped && good("news") && (i.isFund || good("growing")) && i.newsTone != null) {
    verdict = "confirmed";
    title = "Looks like a good dip";
    explanation = `It's ${p1(drawdownPct)} cheaper than its high, it has started to recover, the news is good${i.isFund ? "" : " and the company is still growing"}. That's the set-up you're looking for, though nothing guarantees the price goes up.`;
  } else {
    verdict = "wait";
    title = "Wait: not confirmed yet";
    explanation = `It's ${p1(drawdownPct)} cheaper than its high, but these checks haven't passed yet: ${missing.join(", ")}.`;
  }
  return { verdict, title, explanation, drawdownPct, checks, redFlags };
}
