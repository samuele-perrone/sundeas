# CLAUDE.md

## Commands

```bash
npm run dev      # Start dev server on localhost:3000
npm run build    # Production build
npm run lint     # ESLint
npm run test:unit # Node test runner via tsx (lib/**/*.test.ts)
npm run test:e2e # Playwright responsive tests (phone 360/412, tablet 768, desktop 1280; light + dark)
```

Responsive tests live in `e2e/` (see `e2e/README.md`): no sideways overflow, tap targets ≥24px, text ≥10px, theme switch, auth redirects. Signed-in pages are tested only when `e2e/.auth/user.json` exists. Run them after any layout change. Migrations applied manually via Supabase dashboard SQL editor.

## Architecture

**Stack:** Next.js 16 App Router · Supabase (Postgres + Auth + RLS) · Tailwind CSS v4 · Anthropic Claude API · Resend · Vercel

Supabase project: **Sundeas** (`xlqnxdrhjyxouveqliln`, eu-west-1, free tier — auto-pauses when idle). Vercel project: `sundeas` (sundeas.com). The previous Open Banking app's tables were dropped on 2026-12-15 (local JSON backup in `backups/`, git-ignored).

### What this app does

Sundeas (brand name — no ".AI") is a portfolio tracking and insights platform. It:
1. **Tracks** — connects to Trading 212 (read-only API) or accepts manual holdings
2. **Informs** — AI generates insights about a user's portfolio using Claude API

**Critical:** The app is NOT a financial adviser. Every AI output must be framed as educational information, never personal advice. The disclaimer "This is not financial advice. Past performance is not a guarantee of future results." must appear alongside all AI-generated content.

### Supabase clients

- `lib/supabase/server.ts` — cookie-based client for Server Components and Route Handlers
- `lib/supabase/client.ts` — browser client for Client Components
- `lib/supabase/admin.ts` — service-role client: cron routes, Trading 212 connect/sync, and the Dip finder page after its superadmin check

Permissions: users can't write `profiles` (except `display_name`) or `insights`, and can't read `portfolios.t212_api_key/secret` — so never `select("*")` on `portfolios` with a user client. Column grants are at the end of `supabase/schema.sql`.

Trading 212 sync has one path, `lib/t212-sync.ts` (connect, Sync button, cron): prices are stored **in GBP** (currency from T212's instrument list, rate from Alpha Vantage), closed positions are deleted, `cash_available` is uninvested cash only.

### Auth

Supabase Auth with Google/Apple OAuth + Magic Link (no passwords). Callback at `/api/auth/callback/route.ts`. Profile row auto-created on sign-up via database trigger.

**Sign-ups are invite only:** a `before insert` trigger on `auth.users` (`require_approved_email`) refuses any email not in the `allowed_emails` table (service role only). Approve someone by adding a row in the Supabase table editor. It only affects new accounts; removing a row doesn't lock out an existing one. Supabase reports a refusal as `signup_not_approved` or "Database error saving new user"; `isSignupRefused()` (`lib/auth/signup-refused.ts`) lets the login form and auth callback turn it into a "not approved" message.

### Styling

Tailwind CSS v4 — `@import "tailwindcss"` and `@theme` blocks in `globals.css`. No `tailwind.config.*` file.

Theme: light/dark/system via `data-theme` on `<html>` (set before paint by `THEME_SCRIPT` in `lib/theme.ts`; choice in `localStorage.theme`). Colours are CSS vars in `globals.css` — use `var(--accent)` for text/tints and `bg-[var(--accent)]` for solid fills (dark mode swaps it to `--accent-solid`). `dark:` variants follow the chosen theme. Logo: `app/components/Logo.tsx` (navy on light, white on dark). Emails stay light-only.

Gotcha: never import a plain value (string, constant) from a `"use client"` file into a server component: it arrives as a lazy client reference and caused intermittent React #418 hydration errors. Keep shared values in `lib/`. Components that accept a `className` containing `hidden` must drop their own base `inline-flex` (Tailwind ordering), as `Logo` and `ThemeToggle` do.

Tickers: `tickerDisplay()` (keeps T212's London `l`, e.g. `VWRPl`) is the data key; use `displayTicker()` for anything people see. "Ideas to research" example ETFs come only from `lib/etf-catalog.ts`. Each gets an outlook (news tone, why it could rise, what could hold it back, real 7/30-day trend, 1–2 news links) from `addIdeaOutlooks()` in `lib/insights.ts`, using `lib/idea-context.ts` (Finnhub general news matched by the catalog's `news` keywords, falling back to the fund's top-company news). Never price forecasts.

Market hours: `lib/market-hours.ts` (LSE + US regular sessions, shown in UK time on the dashboard and in emails; unknown bare tickers show nothing). Holiday/half-day lists cover through 2027 — **update them each year**; unit tests in `lib/market-hours.test.ts`.

Home screen is `/dashboard` (holdings, "Potential buys to research", briefing, news); `/portfolio` only redirects there. Holdings and potential buys use one item layout everywhere (number, ticker, name, signal, market hours, reason, **Why it could rise / What could hold it back**, news tone + 7/30-day trend): `app/components/BriefingItem.tsx` on the dashboard, `briefingItemHtml()` in `lib/emails/daily-digest.ts` — change both together. The signals call returns upside/risks/tone per holding. For superadmins the email also has the **Today's dips** list (every dip with its two signals, same order as the page via `rankDips()` in `lib/research/dip-list.ts`) and the full check for the best three (`lib/research/dip-digest.ts`). The digest email shows the same "Potential buys to research" list, right after the holdings — both read the latest saved insight, so they always match.

### AI calls (`lib/insights.ts`)

Model `claude-opus-5-5` at effort `medium` (constants `MODEL` / `EFFORT`), three calls per portfolio per sync: briefing, per-holding signals, idea outlooks. All use structured outputs (`messages.parse` + Zod schemas), so never regex-parse JSON. Every reply goes through `askChecked()`: stat-like figures (%, £/$, decimals) must appear in the prompt's data (`lib/figure-check.ts`); offenders trigger one retry, then the sentences containing them are dropped. Refusals and `max_tokens` cut-offs throw (signals/outlooks failures don't block the briefing). SDK is 0.90.x — server-side refusal `fallbacks` need the 1.x SDK.

### Dip finder page (`/dip-finder`, superadmin-only; `/charts` redirects)

**Two signals per company, everywhere (list, company check, email):** **News** (shown as Looking better / Looking worse / Neutral, stored as buy/sell/neutral: Opus reads each dip's last 3 days of headlines in one batch call, `/api/dip-signals` daily 06:30 UK, stored on the `dip_scans` row as `newsSignal`/`newsReason`) and **Price trend** (rules in `lib/research/signals.ts`: this week's move + distance from the yearly low, stored as `trend`/`trendReason`). `combine()` → both better = worth a closer look, mixed = wait, both worse = be careful; the list is sorted that way. The company check (`getTickerRead`) gets the morning news signal as `newsHint` so it agrees with the list. UI: `app/components/dip-finder/Signals.tsx`.

**Audience: a software engineer with no finance background.** Keep everything in plain English (no "52-week", "support", "MACD" outside the Advanced section): what's shown up front is the dip list, the "Is X worth buying on this dip?" checklist and news, a one-line price chart (`SimpleChart`), and price alerts. The full trader's chart, patterns and backtest sit in a closed "Advanced (for traders)" section. Only the selected ticker's prices are fetched. Layout: three columns from `lg` (1024px, incl. tablet landscape) — left sidebar (search, your stocks, today's drops), middle (`TickerMain`: dip check + simple chart + Advanced), right sidebar (`TickerFacts`: facts at a glance + alerts); sidebars are sticky. Middle and right panels stream under `<Suspense key={ticker}>` so clicks are soft navigations without a page reload; search uses `router.push`. Finnhub research is cached 1h (`lib/research/research-cache.ts`) and shared by the facts panel and the dip check.


The page is built around the user's approach: **buy a dip only with confirmation**. Top: **Dip finder** (`/api/dip-scan`, 06:00 UK Tue–Sat, ~47 US stocks in `lib/research/dip-scan.ts` `UNIVERSE`, Finnhub quote/metrics/analysts only, stored in `dip_scans`). Then **"Is X worth buying on this dip?"** (`lib/research/read.ts`, cached per ticker per day): the verdict is the deterministic checklist in `lib/research/dip.ts` (dropped ≥15%? stopped falling? good news? business growing? pros agree? + red flags) → *Dip with confirmation / wait / falling knife / not a dip*; Opus only judges the news tone and explains, citing stories by id. Unit tests use real JPM/CRWV/MSTR numbers. The chart and technical detail below are for reference.

TrendSpider-style chart reading, visible only to profiles with `role = 'superadmin'` (`lib/auth/superadmin.ts`; the page 404s and the nav link is hidden for everyone else). Daily candles from Alpha Vantage compact (~100 days, free tier) cached 12h via `unstable_cache` in `lib/technical/candles.ts` (failures are thrown, so never cached). Pure, unit-tested engine in `lib/technical/`: indicators (SMA/EMA/RSI/MACD), pivots, trendlines, support/resistance, volume profile + thin zone, patterns (inverse/H&S, double bottom/top, range, 20-day breakouts, MACD/MA crosses, RSI), and an event-study backtest (5/10/20-day forward returns vs baseline). Every finding carries a "what would prove it wrong". Chart: `lightweight-charts` v5 in `app/components/charts/ChartView.tsx`. Price alerts: `price_alerts` table (RLS, own rows), `/api/alerts`, checked against the latest close by the daily sync (`lib/price-alerts.ts`), emailed once then deactivated.

### Market movers (`lib/research/market-movers.ts`)

The daily briefing's market-wide stories, so the user hears about companies they don't hold (e.g. Apple–Micron). The sync gathers candidates once (Finnhub general + merger feeds, plus the last 2 days of the 8 mega caps' and US holdings' company feeds, deduped, newest 90), then Opus picks 5–8 per portfolio by number (no invented headlines/links) with why it matters, affected companies (+impact) and "why it matters to you". Stored on the insight as `marketMovers`; rendered by `app/components/MarketMovers.tsx` (dashboard; company chips link to `/dip-finder` for superadmins) and `moverHtml()` in the email.

### Market data (`lib/market-data.ts`)

Free tiers only: Finnhub = US company news; Alpha Vantage = daily prices (London as `.LON`, 1 req/s, 25/day). ETFs get news about their top 5 companies instead (`lib/etf-constituents.ts`): London ETFs map to a US twin fund (VWRP → VT, …) whose holdings come from Alpha Vantage `ETF_PROFILE`; each story is tagged "Company ≈X% of fund". To support another ETF, add it to `US_TWIN`.

### Scheduled jobs (`vercel.json` `schedules`, timezone Europe/London)

| Name | Route | UK time |
|---|---|---|
| `dip-scan` | `/api/dip-scan` | 06:00 Tue–Sat — prices of ~46 US stocks + price-trend signal |
| `dip-signals` | `/api/dip-signals` | 06:30 daily — news signal for each dip (one AI call) |
| `daily-briefing` | `/api/sync-portfolios` | 07:00 daily — generates the briefings, sends the emails, then the morning Telegram review |
| `dip-watch` | `/api/dip-watch` | every 4 hours (00, 04, 08…) — refreshes dip prices/news, Telegram message on new BUYs |
| `account-review` | `/api/telegram-review` | 12:00 and 19:00 daily — Telegram account review (the 07:00 one is part of `daily-briefing`) |
| `scorecard` | `/api/scorecard` | Saturdays 10:00 — BUY labels against VWRP |
| `telegram-evening` | `/api/telegram-review` | 21:15 Mon–Fri — the same message after the US close (skipped when no market traded) |

**The Telegram BUY rule** (`lib/research/telegram-verdict.ts`, test results in its header): at least 15% below the highest close of the year **and** above the 200-day average, held about 3 months. Chosen on 2026-12-30 after testing 13 rules on 10 years of prices; promising, not proven. **No SELL label** (it had no value in the test) and news never decides a label. Don't change the rule without a new test. `addLongTerm()` stores the two averages on `dip_scans` rows at 06:00 and every 4 hours.

**Scorecard** (`lib/research/scorecard.ts`): `logBuys()` saves each BUY in `buy_signals` (one per company per 91 days); results against VWRP, in pounds, are recomputed from Yahoo closes. Sent Saturdays 10:00, or on `scorecard`.

**Telegram alerts** (`lib/research/dip-watch.ts`; pure rules in `dip-alerts.ts`; `lib/telegram.ts`): sent when a company passes the BUY rule for two checks in a row with a new price each time (`streak`), at most once per company per 91 days. Silent 22:00–08:00 UK. State in `dip_alert_state`, saved only after a successful send so failures retry. It updates the latest `dip_scans` rows in place, so the page matches the message. Does nothing until both Telegram env vars are set.

**Regular Telegram message** (`lib/research/telegram-review.ts`, 07:00 / 12:00 / 19:00 / 21:15): **keep it short and simple** (user's request): account value, what they have, then dip suggestions. What they own shows HOLD, with a reminder once a share has been held 3 months; dips show BUY. News is one information line. `RULE_NOTE` and the disclaimer stay on every message. Only AI use: one call reading headlines. "Today" compares with the saved 07:00 snapshot. Preview: add `?send=0`.

**Outside Telegram, never label signals "Buy" or "Sell"** (page, email, dashboard badges via `VERDICT_LABEL`; Telegram uses them since 2026-12-30 at the user's explicit request): the user bought shares because of that wording on 2026-12-29. The price-trend rule has no predictive value (5-year test in `signals.ts`, `TREND_TEST_NOTE`), and that note is shown with the legend.

**The user's account in Telegram** (`lib/t212-history.ts`, `lib/research/telegram-portfolio.ts`): `portfolio` and `trades` read Trading 212 live (holdings, orders, deposits, dividends; read-only) with no AI; AI answers get the same facts. Gain = account value − net deposits. `portfolio_snapshots` stores one value a day from the daily sync, for progress over time.

**Telegram replies** (`/api/telegram` webhook, `lib/research/telegram-reply.ts`): answers posts in the `TELEGRAM_CHAT_ID` chat only. `dips`, `buy`, `scorecard`, `portfolio`, `trades`, `help` need no AI; anything else goes to `research()` in `lib/ai.ts`: an Opus tool loop with `market_stats` (`lib/market-stats.ts`, any symbol, unofficial Yahoo Finance endpoint, so it may fail) and web search ($10 per 1,000 searches, max 4 per question), on top of the stored scan, headlines and account. Figures must come from the prompt, a tool result or a cited page; sources are listed under the answer. Memory: `lib/research/telegram-memory.ts` saves questions, answers and alerts in `telegram_messages`; the last 20 go into the prompt, rows older than 30 days are deleted, `forget` clears them. The user asked for direct, data-based views ("leans positive/negative/mixed") without padding; still no forecasts of our own, amounts or buy/sell instructions. Requests are authenticated by a header derived from the bot token. After changing the bot token, run `npx tsx --env-file=.env.local scripts/telegram-webhook.ts` again.

Vercel Schedules, not legacy `crons` (UTC only, so times would shift in summer). Run one now: `npx vercel@latest schedules invoke <name>`.

Secured with `Authorization: Bearer $CRON_SECRET` via `isCronRequest()` (`lib/auth/cron.ts`). `/api/sync-portfolios?email=0` runs without sending emails. Email HTML: everything passes through `escapeDeep()`; Resend returns errors instead of throwing, so check `error`.

### Key env vars

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
ANTHROPIC_API_KEY
RESEND_API_KEY
RESEND_FROM
CRON_SECRET
NEXT_PUBLIC_APP_URL
NEXT_PUBLIC_GA_MEASUREMENT_ID
ALPHA_VANTAGE_API_KEY   # fallback news/price source (London tickers use .LON)
FINNHUB_API_KEY         # primary news/price source
TELEGRAM_BOT_TOKEN      # from @BotFather; dip alerts
TELEGRAM_CHAT_ID        # chat that receives them
```

### Database schema (key tables)

- `profiles` — extends auth.users (display_name, onboarding_completed, risk_profile jsonb)
- `modules` — education content (unused: Learn section removed 2026-12-15) (slug, title, body_md, video_url, tags[], published)
- `user_module_progress` — which modules a user has completed
- `portfolios` — user portfolios (source: trading212 | manual, t212_api_key stored server-side)
- `holdings` — individual ETF/share positions (ticker, quantity, target_weight)
- `insights` — AI-generated portfolio insights (content, market_context jsonb)

Schema in `supabase/schema.sql`.

### Mobile client

A React Native + Expo app will live in `mobile/` (not yet scaffolded). It is a thin client — all business logic lives in Next.js API routes. The mobile app never holds API secrets.
