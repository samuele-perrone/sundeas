import { createAdminClient } from "@/lib/supabase/admin";
import { tickerDisplay, displayTicker } from "@/lib/t212";
import { syncT212Portfolio } from "@/lib/t212-sync";
import { saveSnapshot } from "@/lib/t212-history";
import { isCronRequest } from "@/lib/auth/cron";
import { getMarketData, type NewsArticle, type PriceTrend } from "@/lib/market-data";
import { addIdeaOutlooks, generateDailyInsight, saveInsight, type HoldingSummary } from "@/lib/insights";
import { createIdeaContextLoader } from "@/lib/idea-context";
import { marketHoursLine } from "@/lib/market-hours";
import { checkPriceAlerts } from "@/lib/price-alerts";
import { gatherMoverCandidates, pickMarketMovers } from "@/lib/research/market-movers";
import { sendReview } from "@/lib/research/telegram-review";
import { telegramConfigured } from "@/lib/telegram";
import { loadDipDigest, type DipDigest } from "@/lib/research/dip-digest";
import { exchangeFor } from "@/lib/market-hours";
import { dailyDigestEmail } from "@/lib/emails/daily-digest";
import { Resend } from "resend";
import { NextRequest, NextResponse } from "next/server";

// Cron job — runs daily at 7am UK time (vercel.json)
// Briefings, market movers and up to 3 dip checks (AI calls) can take a few minutes.
export const maxDuration = 300;

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM = process.env.RESEND_FROM!;
const APP_URL = process.env.NEXT_PUBLIC_APP_URL!;

const FOCUS_LABELS: Record<number, string> = {
  0: "Long-term perspective",
  1: "Week ahead",
  2: "Holding deep-dive",
  3: "Risk & concentration",
  4: "Diversification gaps",
  5: "Weekly wrap",
  6: "Investing concepts",
};

interface Holding {
  portfolio_id: string;
  ticker: string;
  name: string | null;
  quantity: number | null;
  avg_buy_price: number | null;
  current_price: number | null;
  target_weight: number | null;
}

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  const admin = createAdminClient();
  // ?email=0: a test run that saves everything but sends no digest emails (cron calls never pass it).
  const sendEmails = request.nextUrl.searchParams.get("email") !== "0";
  // ?telegram=0: a test email without the Telegram review.
  const sendTelegram = sendEmails && request.nextUrl.searchParams.get("telegram") !== "0";

  // Every portfolio — both Trading 212-connected and manual (manual holdings are already in the DB).
  const { data: portfolios } = await admin
    .from("portfolios")
    .select("id, name, user_id, source, t212_api_key, t212_api_secret");

  if (!portfolios?.length) {
    const alerts = await checkPriceAlerts(admin).catch((err) => (console.error("Price alerts failed:", err), null));
    return NextResponse.json({ ok: true, synced: 0, alerts });
  }

  // Step 1: pull fresh holdings + cash for every Trading 212-connected portfolio.
  for (const portfolio of portfolios) {
    if (portfolio.source !== "trading212" || !portfolio.t212_api_key) continue;
    try {
      await syncT212Portfolio(admin, portfolio);
    } catch (err) {
      console.error(`T212 sync failed for portfolio ${portfolio.id}:`, err);
    }
    // Best effort: a daily value for "how am I doing over time".
    await saveSnapshot(admin, portfolio).catch((err) => console.error(`Snapshot failed for portfolio ${portfolio.id}:`, err));
  }

  // Step 2: load every holding (now up to date) across every portfolio.
  const { data: allHoldings } = await admin
    .from("holdings")
    .select("portfolio_id, ticker, name, quantity, avg_buy_price, current_price, target_weight");

  const holdingsByPortfolio = new Map<string, Holding[]>();
  for (const h of (allHoldings ?? []) as Holding[]) {
    const list = holdingsByPortfolio.get(h.portfolio_id) ?? [];
    list.push(h);
    holdingsByPortfolio.set(h.portfolio_id, list);
  }

  // Step 3: fetch news + price trend once per distinct ticker, shared across every portfolio that holds it.
  const distinctTickers = [...new Set((allHoldings ?? []).map((h) => tickerDisplay(h.ticker)))];
  const newsByTicker: Record<string, NewsArticle[]> = {};
  const trendByTicker: Record<string, PriceTrend | null> = {};

  for (const ticker of distinctTickers) {
    const { news, trend } = await getMarketData(ticker);
    newsByTicker[ticker] = news;
    trendByTicker[ticker] = trend;

    if (news.length > 0) {
      await admin.from("news_items").upsert(
        news.map((n) => ({
          ticker,
          headline: n.headline,
          summary: n.summary,
          url: n.url,
          // ETF constituent stories carry their company + weight, e.g. "Apple ≈4.1% of fund · Reuters"
          source: n.about ? `${n.about} · ${n.source}` : n.source,
          sentiment_score: n.sentimentScore,
          published_at: n.publishedAt,
        })),
        { onConflict: "ticker,url" }
      );
    }
  }

  // Step 4: generate + save an insight, and email the digest, per portfolio.
  const loadIdeaContext = createIdeaContextLoader(); // shared across portfolios: one fetch per ETF

  // Market-wide news for "Market movers": fetched once, picked per portfolio (relevance differs).
  const usHoldings = [...new Set((allHoldings ?? []).filter((h) => exchangeFor(h.ticker)?.id === "US").map((h) => tickerDisplay(h.ticker)))];
  const moverCandidates = await gatherMoverCandidates(usHoldings).catch((err) => {
    console.error("Market movers: fetching news failed:", err);
    return [];
  });

  // Dip finder section (superadmins only while it's being tested): built once, from this morning's scan.
  const superadminIds = new Set(
    ((await admin.from("profiles").select("id").eq("role", "superadmin")).data ?? []).map((p) => p.id as string)
  );
  let dipDigest: DipDigest | null = null;
  if (portfolios.some((p) => superadminIds.has(p.user_id))) {
    dipDigest = await loadDipDigest(admin).catch((err) => {
      console.error("Dip digest failed:", err);
      return null;
    });
  }
  let synced = 0;
  let emailed = 0;
  let errors = 0;
  const date = new Date().toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });

  for (const portfolio of portfolios) {
    const holdings = holdingsByPortfolio.get(portfolio.id) ?? [];
    if (holdings.length === 0) continue;

    try {
      const totalValue = holdings.reduce(
        (sum, h) => sum + (h.quantity ?? 0) * (h.current_price ?? 0), 0
      );
      const totalPnl = holdings.reduce(
        (sum, h) => sum + (h.quantity ?? 0) * ((h.current_price ?? 0) - (h.avg_buy_price ?? 0)), 0
      );

      const holdingSummaries: HoldingSummary[] = holdings
        .map((h): HoldingSummary => {
          const bareTicker = tickerDisplay(h.ticker);
          const isTracked = h.quantity != null;
          const value = isTracked ? h.quantity! * (h.current_price ?? 0) : undefined;
          const allocationPct = isTracked && totalValue > 0 ? (value! / totalValue) * 100 : undefined;
          const pnlPct =
            isTracked && h.avg_buy_price
              ? (((h.current_price ?? 0) - h.avg_buy_price) / h.avg_buy_price) * 100
              : undefined;
          return {
            ticker: bareTicker,
            name: displayTicker(h.name ?? bareTicker),
            marketHours: marketHoursLine(h.ticker),
            quantity: h.quantity,
            avgBuyPrice: h.avg_buy_price,
            currentPrice: h.current_price,
            value,
            allocationPct,
            pnlPct,
            targetWeight: h.target_weight,
          };
        })
        .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

      const tickerNews = Object.fromEntries(
        holdingSummaries.map((h) => [h.ticker, newsByTicker[h.ticker] ?? []])
      );
      const tickerTrend = Object.fromEntries(
        holdingSummaries.map((h) => [h.ticker, trendByTicker[h.ticker] ?? null])
      );

      const todayDate = new Date().toISOString();
      const insight = await generateDailyInsight(
        holdingSummaries, totalValue, "GBP", todayDate, tickerNews, tickerTrend
      );
      // The day's biggest stories market-wide (best effort; never blocks the digest).
      try {
        insight.marketMovers = await pickMarketMovers(moverCandidates, holdingSummaries, tickerNews);
        if (!insight.marketMovers.length) insight.debug = { ...insight.debug, marketMovers: `empty (${moverCandidates.length} candidates)` };
      } catch (err) {
        console.error(`Market movers failed for portfolio ${portfolio.id}:`, err);
        insight.debug = { ...insight.debug, marketMovers: String(err).slice(0, 500) };
      }

      // Real news + price trend behind each idea's example fund (best effort; never blocks the digest).
      try {
        insight.suggestions = await addIdeaOutlooks(insight.suggestions, loadIdeaContext);
      } catch (err) {
        console.error(`Idea outlooks failed for portfolio ${portfolio.id}:`, err);
      }
      await saveInsight(portfolio.id, insight);

      const { data: { user: authUser } } = await admin.auth.admin.getUserById(portfolio.user_id);
      const userEmail = authUser?.email;
      if (userEmail && sendEmails) {
        const dayFocus = FOCUS_LABELS[new Date().getDay()];
        // Resend reports failures in the result instead of throwing.
        const { error: sendError } = await resend.emails.send({
          from: FROM,
          to: userEmail,
          subject: `${dayFocus} — ${date}`,
          html: dailyDigestEmail({
            portfolioName: portfolio.name,
            totalValue,
            totalPnl,
            holdings: holdingSummaries,
            insight,
            appUrl: APP_URL,
            date,
            focusLabel: dayFocus,
            dips: superadminIds.has(portfolio.user_id) ? dipDigest : null,
          }),
        });
        if (sendError) throw new Error(`Email not sent: ${sendError.message}`);
        emailed++;
      }

      synced++;
    } catch (err) {
      console.error(`Insight/email failed for portfolio ${portfolio.id}:`, err);
      errors++;
    }
  }

  // Step 5: price alerts from the Charts page (never blocks the digests above).
  const alerts = await checkPriceAlerts(admin).catch((err) => (console.error("Price alerts failed:", err), null));

  // Step 6: the Telegram account review, last because it's another AI call (best effort).
  const telegram =
    sendTelegram && telegramConfigured()
      ? await sendReview(admin, "morning").catch((err) => (console.error("Morning Telegram review failed:", err), false))
      : false;

  return NextResponse.json({ ok: errors === 0, synced, emailed, telegram, errors, tickers: distinctTickers.length, alerts });
}
