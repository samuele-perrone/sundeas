import { displayTicker } from "@/lib/t212";
import { marketHoursLine } from "@/lib/market-hours";
import type { HoldingSummary, PortfolioInsight, HoldingSignal } from "@/lib/insights";

export function dailyDigestEmail({
  portfolioName,
  totalValue,
  totalPnl,
  holdings,
  insight,
  appUrl,
  date,
  focusLabel,
}: {
  portfolioName: string;
  totalValue: number;
  totalPnl: number;
  holdings: HoldingSummary[];
  insight: PortfolioInsight;
  appUrl: string;
  date: string;
  focusLabel?: string;
}) {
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
        ? `<span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700;background:${sigStyle.bg};color:${sigStyle.color};">${sig.verdict}</span>`
        : "";
      const marketLine = h.marketHours
        ? `<div style="margin-top:2px;font-size:11px;color:#5b6b82;font-style:normal;">${h.marketHours}</div>`
        : "";
      const rationaleRow = sig || marketLine
        ? `<tr style="border-bottom:1px solid #e1e7f0;">
            <td colspan="3" style="padding:0 0 8px;font-size:11px;color:#5b6b82;">${sig ? `<em>${sig.rationale}</em>` : ""}${marketLine}</td>
           </tr>`
        : "";
      return `
      <tr style="border-bottom:${sig || marketLine ? "none" : "1px solid #e1e7f0"};">
        <td style="padding:10px 0 ${sig || marketLine ? "2px" : "10px"};font-size:13px;color:#0b1730;font-weight:600;">${h.name}${signalBadge}</td>
        <td style="padding:10px 0 ${sig ? "2px" : "10px"};font-size:13px;color:#5b6b82;text-align:right;">${isTracked ? `${h.allocationPct!.toFixed(1)}%` : "watching"}</td>
        <td style="padding:10px 0 ${sig ? "2px" : "10px"};font-size:13px;color:${pnlColour};text-align:right;">${isTracked ? `${h.pnlPct! >= 0 ? "+" : ""}${h.pnlPct!.toFixed(1)}%` : "—"}</td>
      </tr>${rationaleRow}`;
    })
    .join("");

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
          <p style="margin:10px 0 0;font-size:11px;color:#5b6b82;">Market open/close times are UK time, as of when this email was sent.</p>
        </td></tr>

        <!-- Spacer -->
        <tr><td style="height:16px;"></td></tr>

        <!-- Potential buys to research: same list as the dashboard (both read this briefing) -->
        ${insight.suggestions?.length ? `
        <tr><td style="background:#fff;border:1px solid #e1e7f0;border-radius:16px;padding:24px 28px;">
          <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#1e3a8a;text-transform:uppercase;letter-spacing:.08em;">Potential buys to research</p>
          <p style="margin:0 0 16px;font-size:12px;color:#5b6b82;">As of this briefing · also on your dashboard · market times in UK time, as of sending</p>
          ${insight.suggestions.map((s, i) => `
          <div style="margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid #e1e7f0;">
            <p style="margin:0 0 4px;font-size:14px;font-weight:700;color:#0b1730;">${i + 1}. ${s.exampleTicker ? `<span style="display:inline-block;margin-right:6px;padding:1px 7px;border-radius:6px;background:#eef2fa;color:#1e3a8a;font-size:12px;font-weight:700;">${s.exampleTicker}</span>` : ""}${s.exampleName ?? s.title}</p>
            ${s.exampleName ? `<p style="margin:0 0 4px;font-size:12px;color:#5b6b82;">${s.title}</p>` : ""}
            ${s.exampleTicker && marketHoursLine(s.exampleTicker) ? `<p style="margin:0 0 6px;font-size:11px;color:#5b6b82;">${marketHoursLine(s.exampleTicker)}</p>` : ""}
            <p style="margin:0;font-size:13px;line-height:1.6;color:#5b6b82;">${s.reason}</p>
            ${s.outlook ? `
            <p style="margin:8px 0 0;font-size:12px;line-height:1.6;color:#0b1730;"><strong>Why it could rise:</strong> ${s.outlook.upside}</p>
            <p style="margin:4px 0 0;font-size:12px;line-height:1.6;color:#0b1730;"><strong>What could hold it back:</strong> ${s.outlook.risks}</p>
            <p style="margin:4px 0 0;font-size:11px;color:#5b6b82;">News tone: ${s.outlook.tone}${s.outlook.trend7d != null ? ` · 7 days ${s.outlook.trend7d >= 0 ? "+" : "−"}${Math.abs(s.outlook.trend7d).toFixed(1)}%` : ""}${s.outlook.trend30d != null ? ` · 30 days ${s.outlook.trend30d >= 0 ? "+" : "−"}${Math.abs(s.outlook.trend30d).toFixed(1)}%` : ""}</p>` : ""}
          </div>`).join("")}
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
