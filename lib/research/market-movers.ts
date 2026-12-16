import { z } from "zod";
import { askChecked } from "@/lib/ai";
import { ETF_CATALOG, baseTicker } from "@/lib/etf-catalog";
import { getFundCompanies } from "@/lib/etf-constituents";
import { dropSentencesWith } from "@/lib/figure-check";
import { fetchCompanyNews, fetchMarketNews } from "@/lib/finnhub";
import type { HoldingSummary } from "@/lib/insights";
import type { NewsArticle } from "@/lib/market-data";

/**
 * Market movers: the handful of stories from the whole market that matter most today, so the
 * briefing isn't limited to what the user already holds (e.g. Apple's deal with Micron, Anthropic
 * and Nvidia). Candidates come from Finnhub's general + merger feeds and the biggest companies'
 * own feeds; Opus picks and explains them, referencing stories by number (no invented headlines
 * or links), and says when a story touches the user's holdings.
 */

export interface MarketMover {
  title: string;
  headline: string; // original, as published
  url: string;
  source: string;
  publishedAt: string;
  whyItMatters: string;
  companies: { name: string; ticker: string | null; impact: "positive" | "negative" | "mixed" }[];
  relevantToYou: string | null;
}

/** The biggest US companies: their own feeds carry the deals and partnerships that move markets. */
const MEGA_CAPS = ["NVDA", "AAPL", "MSFT", "AMZN", "GOOGL", "META", "TSLA", "AVGO"];

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

/** Fetched once per sync, shared across portfolios. `extraTickers`: US holdings (e.g. ANT). */
export async function gatherMoverCandidates(extraTickers: string[] = []): Promise<NewsArticle[]> {
  const since = Date.now() - 36 * 3600 * 1000;
  const day = (offset: number) => new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10);
  const [general, merger] = await Promise.all([fetchMarketNews("general"), fetchMarketNews("merger")]);
  const company: NewsArticle[] = [];
  for (const t of [...new Set([...MEGA_CAPS, ...extraTickers])]) {
    // Each company's feed is long; its most recent handful is enough to catch the big stories.
    company.push(...(await fetchCompanyNews(t, day(2), day(0))).slice(0, 8));
  }
  const seenUrl = new Set<string>();
  const seenHeadline = new Set<string>();
  return [...general, ...merger, ...company]
    .filter((n) => {
      if (!n.headline || new Date(n.publishedAt).getTime() < since) return false;
      const h = norm(n.headline);
      if (seenUrl.has(n.url) || seenHeadline.has(h)) return false;
      seenUrl.add(n.url);
      seenHeadline.add(h);
      return true;
    })
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, 90);
}

const MoversSchema = z.object({
  stories: z.array(
    z.object({
      newsId: z.number().int(),
      title: z.string(),
      whyItMatters: z.string(),
      companies: z.array(
        z.object({ name: z.string(), ticker: z.string().nullable(), impact: z.enum(["positive", "negative", "mixed"]) })
      ),
      relevantToYou: z.string().nullable(),
    })
  ),
});

export async function pickMarketMovers(
  candidates: NewsArticle[],
  holdings: HoldingSummary[],
  newsByTicker: Record<string, NewsArticle[]>
): Promise<MarketMover[]> {
  if (candidates.length === 0) return [];

  // What the user owns, including each fund's ~30 largest companies with their weights, so the
  // model can say "Broadcom is about 1.2% of VWRP" instead of guessing whether a fund holds it.
  const holdingLines = (
    await Promise.all(
      holdings.map(async (h) => {
        const base = baseTicker(h.ticker);
        const fund = ETF_CATALOG[base];
        const inside = await getFundCompanies(base, 30).catch(() => null);
        const insideLine = inside?.length
          ? `; its ${inside.length} largest companies (approximate share of the fund): ${inside.map((c) => `${c.name} ${c.weightPct.toFixed(1)}%`).join(", ")}`
          : "";
        return `- ${h.name}${fund ? ` (${fund.name}: ${fund.covers})` : ""}${h.allocationPct != null ? `, ${h.allocationPct.toFixed(1)}% of the portfolio` : ""}${insideLine}`;
      })
    )
  ).join("\n");
  void newsByTicker; // kept in the signature for callers; fund weights now come from getFundCompanies

  const list = candidates
    .map((n, i) => `[${i + 1}] ${n.publishedAt.slice(0, 16).replace("T", " ")} ${n.source}: "${n.headline}"${n.summary ? ` — ${n.summary.slice(0, 220)}` : ""}`)
    .join("\n");

  const prompt = `You are writing the "Market movers" section of a beginner investor's morning briefing: the stories from across the market that matter most today, including companies they don't own.

THEIR PORTFOLIO:
${holdingLines}

TODAY'S NEWS (numbered, newest first):
${list}

Pick the 5 to 8 stories most likely to move share prices or matter to investors: big deals, mergers, partnerships, earnings surprises, major product or regulatory news, big moves in large companies, central-bank or economy news. Skip opinion pieces, listicles, "stocks to buy" articles, and minor or repeated stories. Rank the most important first. For each, in "stories":
- "newsId": the story's number above
- "title": a short plain-English headline (max 12 words)
- "whyItMatters": 1-2 sentences on why it matters for the companies involved or the market, explained simply
- "companies": the listed companies it affects most, each with "name", "ticker" (US ticker symbol if it's a US-listed company, else null) and "impact" on that company
- "relevantToYou": 1 sentence if it touches their portfolio (a holding, or a company in one of their funds' lists above, with its weight), else null

Rules: use only the news and portfolio data above; never invent stories, deals or numbers, and use no figures that aren't in that data. Only say a fund holds a company, or give its weight, if the company is in that fund's list above; for any other company, don't guess (at most, say it isn't among the fund's largest holdings). Never forecast prices. Plain English, educational, never "you should".`;

  const { value, unsourced } = await askChecked(MoversSchema, prompt, 16000, "Market movers", (v) =>
    v.stories.flatMap((s) => [s.title, s.whyItMatters, s.relevantToYou ?? ""])
  );
  const clean = (t: string) => dropSentencesWith(t, unsourced);
  const used = new Set<number>();
  return value.stories
    .filter((s) => s.newsId >= 1 && s.newsId <= candidates.length && !used.has(s.newsId) && used.add(s.newsId))
    .slice(0, 8)
    .map((s) => {
      const n = candidates[s.newsId - 1];
      return {
        title: s.title,
        headline: n.headline,
        url: n.url,
        source: n.source,
        publishedAt: n.publishedAt,
        whyItMatters: clean(s.whyItMatters),
        companies: s.companies.slice(0, 4).map((c) => ({
          name: c.name,
          ticker: c.ticker && /^[A-Z][A-Z.]{0,5}$/.test(c.ticker) ? c.ticker : null,
          impact: c.impact,
        })),
        relevantToYou: s.relevantToYou ? clean(s.relevantToYou) || null : null,
      };
    });
}
