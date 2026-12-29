import { displayTicker } from "@/lib/t212";
import { escapeDeep, safeUrl } from "@/lib/emails/escape";
import { marketHoursLine } from "@/lib/market-hours";
import { TREND_TEST_NOTE, VERDICT_LABEL } from "@/lib/research/signals";
import type { DipDigest } from "@/lib/research/dip-digest";
import type { HoldingSummary, PortfolioInsight, HoldingSignal } from "@/lib/insights";

interface DigestInput {
  portfolioName: string;
  totalValue: number;
  totalPnl: number;
  holdings: HoldingSummary[];
  insight: PortfolioInsight;
  appUrl: string;
  date: string;
  focusLabel?: string;
  dips?: DipDigest | null;
}

export function dailyDigestEmail(input: DigestInput) {
  // Headlines and AI text are untrusted: escape everything once, before any of it reaches the HTML.
  const { portfolioName, totalValue, totalPnl, holdings, insight, appUrl, date, focusLabel, dips } = escapeDeep(input);
  const pnlSign = totalPnl >= 0 ? "+" : "−";
  const pnlColour = totalPnl >= 0 ? "#059669" : "#dc2626";

  const signalMap = new Map<string, HoldingSignal>(
    (insight.holdingSignals ?? []).map((s) => [displayTicker(s.ticker).toUpperCase(), s])
  );

  const SIGNAL_STYLE: Record<string, { bg: string; color: string }> = {
    BUY:  { bg: "#d1fae5", color: "#065f46" },
    SELL: { bg: "#fee2e2", color: "#991b1b" },
    HOLD: { bg: "#fef3c7", color: "#92400e" },
  };

  const holdingRows = holdings
    .map((h) => {
      const isTracked = h.allocationPct != null && h.pnlPct != null;
      const pnlColour = isTracked && h.pnlPct! >= 0 ? "#059669" : "#dc2626";
      const sig = signalMap.get(displayTicker(h.ticker).toUpperCase());
      const sigStyle = sig ? SIGNAL_STYLE[sig.verdict] : null;
      const signalBadge = sig && sigStyle
        ? `<span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700;background:${sigStyle.bg};color:${sigStyle.color};">${VERDICT_LABEL[sig.verdict]}</span>`
        : "";
      return `
      <tr style="border-bottom:1px solid #e1e7f0;">
        <td style="padding:10px 0;font-size:13px;color:#0b1730;font-weight:600;">${h.name}${signalBadge}</td>
        <td style="padding:10px 0;font-size:13px;color:#5b6b82;text-align:right;">${isTracked ? `${h.allocationPct!.toFixed(1)}%` : "watching"}</td>
        <td style="padding:10px 0;font-size:13px;color:${pnlColour};text-align:right;">${isTracked ? `${h.pnlPct! >= 0 ? "+" : "−"}${Math.abs(h.pnlPct!).toFixed(1)}%` : "—"}</td>
      </tr>`;
    })
    .join("");

  // "Your holdings" detail: one entry per holding that has a signal, same layout as potential buys.
  const holdingItems = holdings
    .map((h) => ({ h, sig: signalMap.get(displayTicker(h.ticker).toUpperCase()) }))
    .filter((x): x is { h: HoldingSummary; sig: HoldingSignal } => !!x.sig)
    .map(({ h, sig }, i) =>
      briefingItemHtml({
        index: i + 1,
        name: h.name,
        badge: SIGNAL_STYLE[sig.verdict] ? { text: VERDICT_LABEL[sig.verdict], ...SIGNAL_STYLE[sig.verdict] } : undefined,
        marketLine: h.marketHours ?? null,
        body: sig.rationale,
        outlook: sig.upside && sig.risks && sig.tone
          ? { tone: sig.tone, upside: sig.upside, risks: sig.risks, trend7d: sig.trend7d ?? null, trend30d: sig.trend30d ?? null }
          : null,
      })
    )
    .join("");

  const buyItems = (insight.suggestions ?? [])
    .map((s, i) =>
      briefingItemHtml({
        index: i + 1,
        ticker: s.exampleTicker,
        name: s.exampleName ?? s.title,
        subtitle: s.exampleName ? s.title : null,
        marketLine: s.exampleTicker ? marketHoursLine(s.exampleTicker) : null,
        body: s.reason,
        outlook: s.outlook ?? null,
      })
    )
    .join("");

  const moverItems = (insight.marketMovers ?? []).map((m, i) => moverHtml(m, i + 1)).join("");

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f6f8fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f6f8fb;padding:40px 16px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;">

        <!-- Logo -->
        <tr><td style="padding-bottom:28px;">
          <img src="${appUrl}/apple-icon" width="26" height="26" alt="" style="display:inline-block;vertical-align:middle;border-radius:6px;border:0;"><span style="display:inline-block;vertical-align:middle;margin-left:8px;font-size:20px;font-weight:700;letter-spacing:-0.5px;color:#1e3a8a;">sundeas</span>
          <span style="font-size:13px;color:#5b6b82;margin-left:10px;">${date}</span>
          ${focusLabel ? `<br><span style="display:inline-block;margin-top:8px;font-size:11px;font-weight:600;color:#1e3a8a;text-transform:uppercase;letter-spacing:.08em;">Today: ${focusLabel}</span>` : ""}
        </td></tr>

        <!-- Portfolio summary card -->
        <tr><td style="background:#fff;border:1px solid #e1e7f0;border-radius:16px;padding:28px 28px 20px;">

          <p style="margin:0 0 4px;font-size:12px;font-weight:600;color:#5b6b82;text-transform:uppercase;letter-spacing:.06em;">
            ${portfolioName}
          </p>
          <p style="margin:0 0 20px;font-size:28px;font-weight:700;color:#0b1730;line-height:1.1;">
            £${totalValue.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            <span style="font-size:15px;font-weight:500;color:${pnlColour};margin-left:8px;">
              ${pnlSign}£${Math.abs(totalPnl).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} all-time
            </span>
          </p>

          <!-- Holdings table -->
          <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e1e7f0;">
            <tr>
              <th style="padding:8px 0;font-size:11px;color:#5b6b82;text-align:left;font-weight:600;">Holding</th>
              <th style="padding:8px 0;font-size:11px;color:#5b6b82;text-align:right;font-weight:600;">Allocation</th>
              <th style="padding:8px 0;font-size:11px;color:#5b6b82;text-align:right;font-weight:600;">P&amp;L</th>
            </tr>
            ${holdingRows}
          </table>
        </td></tr>

        <!-- Spacer -->
        <tr><td style="height:16px;"></td></tr>

        <!-- Your holdings: signal + why it could rise / what could hold it back (same layout as the dashboard) -->
        ${holdingItems ? `
        <tr><td style="background:#fff;border:1px solid #e1e7f0;border-radius:16px;padding:24px 28px;">
          <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#1e3a8a;text-transform:uppercase;letter-spacing:.08em;">Your holdings: what could move them</p>
          <p style="margin:0 0 16px;font-size:12px;color:#5b6b82;">Market times in UK time, as of sending</p>
          ${holdingItems}
          <p style="margin:0;font-size:11px;color:#5b6b82;">Signals are educational, not personal recommendations. This is not financial advice. Past performance is not a guarantee of future results.</p>
        </td></tr>

        <!-- Spacer -->
        <tr><td style="height:12px;"></td></tr>` : ""}

        <!-- Market movers: the day's biggest stories across the market (same list as the dashboard) -->
        ${moverItems ? `
        <tr><td style="background:#fff;border:1px solid #e1e7f0;border-radius:16px;padding:24px 28px;">
          <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#1e3a8a;text-transform:uppercase;letter-spacing:.08em;">Market movers: today's biggest stories</p>
          <p style="margin:0 0 16px;font-size:12px;color:#5b6b82;">From across the market, including companies you don't own</p>
          ${moverItems}
          <p style="margin:0;font-size:11px;color:#5b6b82;">Picked by AI from today's market news. This is not financial advice. Past performance is not a guarantee of future results.</p>
        </td></tr>

        <!-- Spacer -->
        <tr><td style="height:12px;"></td></tr>` : ""}

        <!-- Dip finder (superadmins while testing): this morning's best-looking dips, checked -->
        ${dips?.list.length ? `
        <tr><td style="background:#fff;border:1px solid #e1e7f0;border-radius:16px;padding:24px 28px;">
          <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#1e3a8a;text-transform:uppercase;letter-spacing:.08em;">Today's dips (${dips.list.length})</p>
          <p style="margin:0 0 10px;font-size:12px;color:#5b6b82;">Prices as of ${new Date(dips.scannedOn).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}. Well-known US companies 15% or more below their 1-year high.</p>
          <p style="margin:0 0 6px;padding:10px 12px;border-radius:8px;background:#f6f8fb;font-size:12px;line-height:1.6;color:#5b6b82;">Each company gets two signals: <strong style="color:#0b1730;">News</strong> and <strong style="color:#0b1730;">Price trend</strong>. <strong style="color:#065f46;">Both looking better</strong> = worth a closer look · <strong style="color:#92400e;">mixed</strong> = wait · <strong style="color:#991b1b;">both looking worse</strong> = be careful. ${TREND_TEST_NOTE}</p>
          ${dips.list.map((d) => dipRowHtml(d, appUrl)).join("")}
          ${dips.items.length ? `<p style="margin:22px 0 14px;font-size:11px;font-weight:700;color:#1e3a8a;text-transform:uppercase;letter-spacing:.08em;">A closer look at the best ${dips.items.length}</p>` : ""}
          ${dips.items.map((d, i) => dipItemHtml(d, i + 1, appUrl)).join("")}
          <p style="margin:0;font-size:11px;color:#5b6b82;">Passing the checks doesn't mean the price will rise. This is not financial advice. Past performance is not a guarantee of future results.</p>
        </td></tr>

        <!-- Spacer -->
        <tr><td style="height:12px;"></td></tr>` : ""}

        <!-- Potential buys to research: same list as the dashboard (both read this briefing) -->
        ${buyItems ? `
        <tr><td style="background:#fff;border:1px solid #e1e7f0;border-radius:16px;padding:24px 28px;">
          <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#1e3a8a;text-transform:uppercase;letter-spacing:.08em;">Potential buys to research</p>
          <p style="margin:0 0 16px;font-size:12px;color:#5b6b82;">As of this briefing · also on your dashboard · market times in UK time, as of sending</p>
          ${buyItems}
          <p style="margin:0;font-size:11px;color:#5b6b82;">Ideas to research, not personal recommendations. Check the factsheet, costs and whether it suits you before investing. This is not financial advice. Past performance is not a guarantee of future results.</p>
        </td></tr>

        <!-- Spacer -->
        <tr><td style="height:12px;"></td></tr>` : ""}

        <!-- Market context -->
        <tr><td style="background:#fff;border:1px solid #e1e7f0;border-radius:16px;padding:24px 28px;">
          <p style="margin:0 0 6px;font-size:11px;font-weight:700;color:#1e3a8a;text-transform:uppercase;letter-spacing:.08em;">Market context</p>
          <p style="margin:0;font-size:14px;line-height:1.65;color:#0b1730;">${insight.marketContext}</p>
        </td></tr>

        <!-- Spacer -->
        <tr><td style="height:12px;"></td></tr>

        <!-- Assessment -->
        <tr><td style="background:#fff;border:1px solid #e1e7f0;border-radius:16px;padding:24px 28px;">
          <p style="margin:0 0 6px;font-size:11px;font-weight:700;color:#1e3a8a;text-transform:uppercase;letter-spacing:.08em;">Portfolio assessment</p>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#0b1730;">${insight.assessment}</p>
          <p style="margin:0 0 6px;font-size:11px;font-weight:700;color:#1e3a8a;text-transform:uppercase;letter-spacing:.08em;">Today's suggestion</p>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#0b1730;">${insight.recommendation}</p>
          <p style="margin:0;font-size:13px;line-height:1.6;color:#5b6b82;border-top:1px solid #e1e7f0;padding-top:14px;">
            <strong style="color:#0b1730;">Risk note:</strong> ${insight.riskNote}
          </p>
        </td></tr>

        <!-- CTA -->
        <tr><td style="padding-top:24px;text-align:center;">
          <a href="${appUrl}/dashboard"
            style="display:inline-block;background:#1e3a8a;color:#fff;font-size:14px;font-weight:600;text-decoration:none;padding:13px 32px;border-radius:999px;">
            Open your dashboard →
          </a>
        </td></tr>

        <!-- Disclaimer -->
        <tr><td style="padding-top:24px;text-align:center;">
          <p style="font-size:11px;color:#5b6b82;margin:0;line-height:1.8;">
            Sundeas provides educational information only. Nothing in this email constitutes
            financial advice, a recommendation to buy or sell, or personalised investment guidance.
            AI-generated insights may be incorrect and are not reviewed by a financial professional.
            Prices may be delayed or inaccurate. Past performance is not a guarantee of future results.
            You are solely responsible for your investment decisions.<br>
            <a href="${appUrl}/disclaimer" style="color:#5b6b82;">Full disclaimer</a>
          </p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * One numbered entry, same layout as app/components/BriefingItem.tsx on the dashboard:
 * number, ticker chip, name, badge / subtitle / market hours / body /
 * "Why it could rise" / "What could hold it back" / "News tone · 7 days · 30 days".
 */
function briefingItemHtml(item: {
  index: number;
  ticker?: string | null;
  name: string;
  subtitle?: string | null;
  badge?: { text: string; bg: string; color: string };
  marketLine?: string | null;
  body?: string | null;
  outlook?: { tone: string; upside: string; risks: string; trend7d: number | null; trend30d: number | null } | null;
}) {
  const pct = (v: number | null) => (v == null ? "" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`);
  const o = item.outlook;
  return `
          <div style="margin-bottom:16px;padding-bottom:16px;border-bottom:1px solid #e1e7f0;">
            <p style="margin:0 0 4px;font-size:15px;font-weight:700;color:#0b1730;">${item.index}. ${item.ticker ? `<span style="display:inline-block;margin-right:6px;padding:1px 7px;border-radius:6px;background:#eef2fa;color:#1e3a8a;font-size:12px;font-weight:700;">${item.ticker}</span>` : ""}${item.name}${item.badge ? ` <span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700;vertical-align:middle;background:${item.badge.bg};color:${item.badge.color};">${item.badge.text}</span>` : ""}</p>
            ${item.subtitle ? `<p style="margin:0 0 2px;font-size:13px;color:#5b6b82;">${item.subtitle}</p>` : ""}
            ${item.marketLine ? `<p style="margin:0 0 6px;font-size:12px;color:#5b6b82;">${item.marketLine}</p>` : ""}
            ${item.body ? `<p style="margin:0;font-size:14px;line-height:1.6;color:#5b6b82;">${item.body}</p>` : ""}
            ${o ? `
            <p style="margin:10px 0 0;font-size:13px;line-height:1.6;color:#0b1730;"><strong>Why it could rise:</strong> ${o.upside}</p>
            <p style="margin:6px 0 0;font-size:13px;line-height:1.6;color:#0b1730;"><strong>What could hold it back:</strong> ${o.risks}</p>
            <p style="margin:6px 0 0;font-size:12px;color:#5b6b82;">News tone: ${o.tone}${o.trend7d != null ? ` · 7 days ${pct(o.trend7d)}` : ""}${o.trend30d != null ? ` · 30 days ${pct(o.trend30d)}` : ""}</p>` : ""}
          </div>`;
}

const MOVER_IMPACT: Record<string, { bg: string; color: string }> = {
  positive: { bg: "#d1fae5", color: "#065f46" },
  negative: { bg: "#fee2e2", color: "#991b1b" },
  mixed: { bg: "#fef3c7", color: "#92400e" },
};

/** One "Market movers" story, same layout as app/components/MarketMovers.tsx on the dashboard. */
function moverHtml(m: NonNullable<PortfolioInsight["marketMovers"]>[number], index: number) {
  const when = new Date(m.publishedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  const chips = m.companies
    .map((c) => {
      const st = MOVER_IMPACT[c.impact] ?? MOVER_IMPACT.mixed;
      return `<span style="display:inline-block;margin:0 6px 6px 0;padding:2px 8px;border-radius:6px;font-size:12px;border:1px solid #e1e7f0;"><span style="padding:1px 5px;border-radius:4px;font-size:10px;font-weight:700;background:${st.bg};color:${st.color};">${c.impact}</span> <strong style="color:#0b1730;">${c.ticker ?? c.name}</strong>${c.ticker ? ` <span style="color:#5b6b82;">${c.name}</span>` : ""}</span>`;
    })
    .join("");
  return `
          <div style="margin-bottom:16px;padding-bottom:16px;border-bottom:1px solid #e1e7f0;">
            <p style="margin:0 0 4px;font-size:15px;font-weight:700;color:#0b1730;">${index}. ${m.title}</p>
            <p style="margin:0 0 8px;font-size:12px;color:#5b6b82;"><a href="${safeUrl(m.url)}" style="color:#5b6b82;">${m.headline}</a> · ${m.source} · ${when}</p>
            <p style="margin:0;font-size:13px;line-height:1.6;color:#0b1730;"><strong>Why it matters:</strong> ${m.whyItMatters}</p>
            ${m.relevantToYou ? `<p style="margin:6px 0 0;font-size:13px;line-height:1.6;color:#0b1730;"><strong>Why it matters to you:</strong> ${m.relevantToYou}</p>` : ""}
            ${chips ? `<div style="margin-top:8px;">${chips}</div>` : ""}
          </div>`;
}

const DIP_STYLE: Record<string, { bg: string; color: string }> = {
  confirmed: { bg: "#d1fae5", color: "#065f46" },
  wait: { bg: "#fef3c7", color: "#92400e" },
  avoid: { bg: "#fee2e2", color: "#991b1b" },
  "not-a-dip": { bg: "#eef2fa", color: "#1e3a8a" },
};

const OVERALL_COLOUR: Record<string, string> = { "both-buy": "#065f46", mixed: "#92400e", "both-sell": "#991b1b", pending: "#5b6b82" };

/** One line of "Today's dips": same content as the Dip finder list. */
function dipRowHtml(d: DipDigest["list"][number], appUrl: string) {
  return `
          <div style="padding:11px 0;border-bottom:1px solid #e1e7f0;">
            <a href="${appUrl}/dip-finder?t=${encodeURIComponent(d.ticker)}" style="color:#0b1730;text-decoration:none;font-size:14px;font-weight:700;">${d.name}</a>
            <span style="font-size:12px;color:#5b6b82;"> ${d.ticker} · ${d.drawdownPct.toFixed(0)}% below its 1-year high</span>
            <div style="margin-top:5px;">${sig("News", d.news)} ${sig("Price", d.trend)}</div>
            <div style="margin-top:5px;font-size:13px;font-weight:700;color:${OVERALL_COLOUR[d.overall]};">${d.label}</div>
          </div>`;
}

/** One checked dip, same wording as the Dip finder page. */
function dipItemHtml(d: DipDigest["items"][number], index: number, appUrl: string) {
  const st = DIP_STYLE[d.verdict] ?? DIP_STYLE.wait;
  const growth =
    d.revenueGrowthYoY != null ? ` · sales ${d.revenueGrowthYoY >= 0 ? "up" : "down"} ${Math.abs(d.revenueGrowthYoY).toFixed(0)}% on last year` : "";
  return `
          <div style="margin-bottom:16px;padding-bottom:16px;border-bottom:1px solid #e1e7f0;">
            <p style="margin:0 0 4px;font-size:15px;font-weight:700;color:#0b1730;">${index}. ${d.name} <span style="font-weight:400;color:#5b6b82;">${d.ticker}</span></p>
            <p style="margin:0 0 8px;font-size:13px;color:#0b1730;"><strong>${d.drawdownPct.toFixed(0)}% cheaper</strong> than its 1-year high<span style="color:#5b6b82;">${growth}</span></p>
            <p style="margin:0 0 6px;font-size:14px;font-weight:700;color:#0b1730;">${d.overallLabel}</p>
            <p style="margin:0 0 4px;font-size:13px;line-height:1.6;color:#0b1730;">${sig("News", d.news)} ${d.newsReason ?? ""}</p>
            <p style="margin:0 0 6px;font-size:13px;line-height:1.6;color:#0b1730;">${sig("Price trend", d.trend)} ${d.trendReason}</p>
            <p style="margin:0;font-size:12px;line-height:1.6;color:#5b6b82;"><span style="display:inline-block;padding:1px 6px;border-radius:4px;font-weight:700;background:${st.bg};color:${st.color};">${d.title}</span> ${d.explanation}</p>
            ${d.upside ? `<p style="margin:8px 0 0;font-size:13px;line-height:1.6;color:#0b1730;"><strong>Why it could rise:</strong> ${d.upside}</p>` : ""}
            ${d.risks ? `<p style="margin:6px 0 0;font-size:13px;line-height:1.6;color:#0b1730;"><strong>What could keep it falling:</strong> ${d.risks}</p>` : ""}
            <p style="margin:8px 0 0;font-size:13px;"><a href="${appUrl}/dip-finder?t=${encodeURIComponent(d.ticker)}" style="color:#1e3a8a;font-weight:600;">See the full check →</a></p>
          </div>`;
}

const SIG_STYLE: Record<string, { bg: string; color: string; text: string }> = {
  buy: { bg: "#d1fae5", color: "#065f46", text: "▲ Looking better" },
  sell: { bg: "#fee2e2", color: "#991b1b", text: "▼ Looking worse" },
  neutral: { bg: "#eef2f7", color: "#334155", text: "● Neutral" },
};
function sig(label: string, s: string | null) {
  const st = s ? SIG_STYLE[s] : { bg: "#eef2f7", color: "#5b6b82", text: "not checked" };
  return `<span style="display:inline-block;padding:1px 7px;border-radius:5px;font-size:12px;font-weight:700;background:${st.bg};color:${st.color};">${label}: ${st.text}</span>`;
}
