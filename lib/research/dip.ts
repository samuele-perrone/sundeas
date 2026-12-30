import { passesRule, type LongTerm } from "./buy-rule";

/**
 * "Is this dip worth buying?": the plain-English check behind the Dip finder page. The answer comes only from
 * the tested rule in buy-rule.ts (a big dip that is still in a long-term uptrend). News, sales growth and
 * analysts are shown as background: they weren't part of the test, so they never change the answer.
 */

export type CheckStatus = "pass" | "fail" | "warn" | "unknown";

export interface DipInputs {
  price: number;
  high: number; // used only when `trend` is missing
  trend: LongTerm | null; // highest close of the year and 200-day average
  revenueGrowthYoY: number | null; // null for funds / unknown
  analysts: { buy: number; hold: number; sell: number } | null;
  insiderMspr3m: number | null; // >0 net buying, <0 net selling
  newsTone: "positive" | "negative" | "mixed" | "none" | null; // null = not checked yet
  earningsInDays: number | null;
  isFund: boolean;
}

export interface Check {
  id: "dip" | "uptrend" | "news" | "growing" | "pros";
  question: string;
  status: CheckStatus;
  answer: string;
}

export type DipVerdict = "buy" | "wait" | "not-a-dip" | "fund";

export interface DipResult {
  verdict: DipVerdict;
  title: string;
  explanation: string;
  drawdownPct: number;
  rule: Check[]; // these two decide the answer
  background: Check[]; // information only
  redFlags: string[];
}

export const DIP_THRESHOLD = 15; // % below the high before we call it a dip

const p1 = (n: number) => `${Math.abs(n).toFixed(1)}%`;

export function dipCheck(i: DipInputs): DipResult {
  const high = i.trend?.high ?? i.high;
  const drawdownPct = Math.max(0, ((high - i.price) / high) * 100);
  const isDip = drawdownPct >= DIP_THRESHOLD;
  const fromAverage = i.trend ? (i.price / i.trend.avg200 - 1) * 100 : null;

  const rule: Check[] = [
    {
      id: "dip",
      question: "Has the price dropped at least 15%?",
      status: isDip ? "pass" : "fail",
      answer: `${isDip ? "Yes" : "No"}: it's ${p1(drawdownPct)} below its highest price of the past year (${high.toFixed(2)}).`,
    },
    {
      id: "uptrend",
      question: "Is it still in a long-term uptrend?",
      status: fromAverage == null ? "unknown" : fromAverage > 0 ? "pass" : "fail",
      answer:
        fromAverage == null
          ? "There aren't enough past prices to tell right now."
          : `${fromAverage > 0 ? "Yes" : "No"}: it's ${p1(fromAverage)} ${fromAverage > 0 ? "above" : "below"} its average price of the last 200 trading days.`,
    },
  ];

  const background: Check[] = [
    {
      id: "news",
      question: "Is the news good?",
      status: i.newsTone == null ? "unknown" : i.newsTone === "positive" ? "pass" : i.newsTone === "negative" ? "fail" : "warn",
      answer:
        i.newsTone == null
          ? "Not checked yet."
          : i.newsTone === "positive"
            ? "Yes: recent news is mostly positive."
            : i.newsTone === "negative"
              ? "No: recent news is mostly negative."
              : i.newsTone === "none"
                ? "No recent company news found."
                : "Mixed: some good, some bad.",
    },
  ];
  if (!i.isFund) {
    background.push({
      id: "growing",
      question: "Is the company still growing?",
      status: i.revenueGrowthYoY == null ? "unknown" : i.revenueGrowthYoY > 0 ? "pass" : "fail",
      answer:
        i.revenueGrowthYoY == null
          ? "No sales figures available."
          : `${i.revenueGrowthYoY > 0 ? "Yes" : "No"}: it's selling ${p1(i.revenueGrowthYoY)} ${i.revenueGrowthYoY > 0 ? "more" : "less"} than a year ago.`,
    });
  }
  if (i.analysts || i.insiderMspr3m != null) {
    const total = i.analysts ? i.analysts.buy + i.analysts.hold + i.analysts.sell : 0;
    const buyShare = total ? i.analysts!.buy / total : null;
    const parts: string[] = [];
    if (buyShare != null) parts.push(`${i.analysts!.buy} of ${total} analysts rate it a buy`);
    if (i.insiderMspr3m != null)
      parts.push(i.insiderMspr3m > 0 ? "the company's own executives have been buying its shares lately" : "the company's own executives have been selling its shares lately");
    background.push({
      id: "pros",
      question: "Do professional analysts recommend it?",
      status: buyShare == null ? "unknown" : buyShare >= 0.6 ? "pass" : buyShare < 0.4 ? "fail" : "warn",
      answer: parts.join("; ") + ".",
    });
  }

  const redFlags: string[] = [];
  if (i.newsTone === "negative") redFlags.push("Recent news is mostly negative.");
  if (i.revenueGrowthYoY != null && i.revenueGrowthYoY < 0) redFlags.push("Sales are shrinking.");
  if (i.earningsInDays != null && i.earningsInDays >= 0 && i.earningsInDays <= 7)
    redFlags.push(`Quarterly results ${i.earningsInDays === 0 ? "today" : `in ${i.earningsInDays} day${i.earningsInDays > 1 ? "s" : ""}`}: these often move the price a lot, up or down.`);

  const answer = (verdict: DipVerdict, title: string, explanation: string): DipResult => ({ verdict, title, explanation, drawdownPct, rule, background, redFlags });
  if (i.isFund) return answer("fund", "The rule is for single companies", "It was tested on large US companies, not funds, so there's no label here. The checks below are for information.");
  if (passesRule(i.price, i.trend)) return answer("buy", "BUY: passes the rule", "It's a big dip in a share that is still in a long-term uptrend. The rule is about holding for around 3 months, and about 4 in 10 of these still did worse than the S&P 500.");
  if (!isDip) return answer("not-a-dip", "Not a dip", `It's only ${p1(drawdownPct)} below its highest price of the past year.`);
  return answer("wait", "WAIT: doesn't pass the rule", fromAverage == null ? "It's a big dip, but there aren't enough past prices to check the long-term trend." : "It's a big dip, but the long-term trend is down.");
}
