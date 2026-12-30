-- ============================================================
-- Sundeas AI — Investment Education & Portfolio Tracking
-- Apply via Supabase dashboard SQL editor
-- ============================================================

-- Waitlist (pre-launch email capture)
create table if not exists waitlist (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  created_at timestamptz not null default now()
);
alter table waitlist enable row level security;
-- No user-facing RLS needed — only accessible via service role (API route)

-- Profiles (extends Supabase auth.users)
create table if not exists profiles (
  id uuid references auth.users on delete cascade primary key,
  display_name text,
  onboarding_completed boolean not null default false,
  risk_profile jsonb,        -- answers from the yes/no onboarding wizard
  role text not null default 'user' check (role in ('user', 'superadmin')),
  created_at timestamptz not null default now()
);

alter table profiles enable row level security;
create policy "Users can read own profile" on profiles for select using (auth.uid() = id);
create policy "Users can update own profile" on profiles for update using (auth.uid() = id);

-- Auto-create profile on sign up
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name)
  values (new.id, new.raw_user_meta_data->>'full_name');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();


-- ============================================================
-- Education layer
-- ============================================================

create table if not exists modules (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,       -- e.g. "what-is-an-etf"
  title text not null,
  body_md text not null,
  video_url text,                  -- YouTube embed URL
  order_index int not null default 0,
  tags text[] not null default '{}',  -- e.g. {beginner, etf, isa}
  published boolean not null default true,
  created_at timestamptz not null default now()
);

alter table modules enable row level security;
create policy "Anyone can read published modules" on modules for select using (published = true);

create table if not exists user_module_progress (
  user_id uuid references profiles on delete cascade,
  module_id uuid references modules on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, module_id)
);

alter table user_module_progress enable row level security;
create policy "Users can read own progress" on user_module_progress for select using (auth.uid() = user_id);
create policy "Users can write own progress" on user_module_progress for insert with check (auth.uid() = user_id);


-- ============================================================
-- Portfolio tracking
-- ============================================================

create table if not exists portfolios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles on delete cascade not null,
  name text not null,
  source text not null check (source in ('trading212', 'manual')),
  t212_api_key text,               -- stored server-side only, never sent to client
  t212_api_secret text,            -- optional Basic Auth secret (some T212 key types)
  cash_available decimal,          -- T212 cash balance (synced) or user-entered (manual)
  created_at timestamptz not null default now(),
  unique (user_id, source)
);

alter table portfolios enable row level security;
create policy "Users can manage own portfolios" on portfolios for all using (auth.uid() = user_id);

create table if not exists holdings (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid references portfolios on delete cascade not null,
  ticker text not null,
  name text,
  quantity decimal,                -- null = watch-only (tracked for news/signal, not balance)
  avg_buy_price decimal,
  current_price decimal,
  target_weight decimal,           -- user-defined target allocation %
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (portfolio_id, ticker)
);

alter table holdings enable row level security;
create policy "Users can manage own holdings" on holdings for all
  using (portfolio_id in (select id from portfolios where user_id = auth.uid()));


-- ============================================================
-- News & price trend (shared across users, fetched once per ticker/day)
-- ============================================================

create table if not exists news_items (
  id uuid primary key default gen_random_uuid(),
  ticker text not null,             -- bare ticker, e.g. "VWRP" (see lib/market-data.ts for symbol mapping)
  headline text not null,
  summary text,
  url text not null,
  source text,
  sentiment_score decimal,
  published_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  unique (ticker, url)
);

alter table news_items enable row level security;
create policy "Anyone can read news" on news_items for select using (true);
-- Inserts come only from the cron job via the service-role client, which bypasses RLS.


-- ============================================================
-- Migration for the existing (already-populated) database
-- Run this block once via the Supabase SQL editor against the live DB —
-- the create-table-if-not-exists statements above are for a fresh install only.
-- ============================================================

alter table portfolios add column if not exists cash_available decimal;
alter table holdings alter column quantity drop not null;
alter table holdings alter column quantity drop default;


-- ============================================================
-- AI insights
-- ============================================================

create table if not exists insights (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid references portfolios on delete cascade not null,
  content text not null,           -- AI-generated plain-English insight
  market_context jsonb,            -- snapshot of data used to generate
  generated_at timestamptz not null default now()
);

alter table insights enable row level security;
create policy "Users can read own insights" on insights for select
  using (portfolio_id in (select id from portfolios where user_id = auth.uid()));
-- No insert policy: only the cron job writes insights, with the service role (which bypasses RLS).

-- ============================================================
-- Price alerts (Charts page, superadmin-only for now)
-- Emailed by the daily sync when the latest close crosses the level.
-- ============================================================

create table if not exists price_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  ticker text not null,                 -- as shown on the Charts page, e.g. "VWRP", "MU"
  av_symbol text not null,              -- Alpha Vantage symbol, e.g. "VWRP.LON", "MU"
  direction text not null check (direction in ('above', 'below')),
  level numeric not null check (level > 0),
  note text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  triggered_at timestamptz,
  triggered_price numeric
);

create index if not exists price_alerts_active_idx on price_alerts (active) where active;

alter table price_alerts enable row level security;
create policy "Users read own alerts" on price_alerts for select using (auth.uid() = user_id);
create policy "Users create own alerts" on price_alerts for insert with check (auth.uid() = user_id);
create policy "Users update own alerts" on price_alerts for update using (auth.uid() = user_id);
create policy "Users delete own alerts" on price_alerts for delete using (auth.uid() = user_id);

-- ============================================================
-- Dip finder results (written by /api/dip-scan and /api/dip-signals with the service role;
-- read server-side after the superadmin check, so no user-facing policies)
-- ============================================================

create table if not exists dip_scans (
  scanned_on date not null,
  ticker text not null,
  name text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  primary key (scanned_on, ticker)
);
alter table dip_scans enable row level security;

-- ============================================================
-- Column and write permissions (applied 2026-12-29)
-- ============================================================

-- Users must not be able to change their own role; the app writes profiles with the service role.
revoke insert, update, delete, truncate on profiles from anon, authenticated;
grant update (display_name) on profiles to authenticated;
revoke insert, update, delete, truncate on insights from anon, authenticated;
-- Trading 212 credentials are server-side only.
revoke select on portfolios from anon, authenticated;
grant select (id, user_id, name, source, cash_available, created_at) on portfolios to authenticated;

-- ============================================================
-- Invite-only sign-ups (applied 2026-12-29). Approve someone:
--   insert into allowed_emails (email) values ('person@example.com');
-- On a fresh database, add your own email before the first sign-in.
-- ============================================================

create table if not exists public.allowed_emails (
  email text primary key,
  note text,
  created_at timestamptz not null default now()
);
alter table public.allowed_emails enable row level security;
revoke all on public.allowed_emails from anon, authenticated;

create or replace function public.require_approved_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.allowed_emails a where lower(trim(a.email)) = lower(new.email)
  ) then
    raise exception 'signup_not_approved';
  end if;
  return new;
end;
$$;
revoke execute on function public.require_approved_email() from public, anon, authenticated;

drop trigger if exists require_approved_email on auth.users;
create trigger require_approved_email
  before insert on auth.users
  for each row execute function public.require_approved_email();

-- ============================================================
-- What the 4-hourly Telegram check last saw and last sent per company (service role only)
-- ============================================================

create table if not exists public.dip_alert_state (
  ticker text primary key,
  overall text not null,           -- rule-buy (passes the Telegram BUY rule) | none
  alerted text,                    -- last verdict sent: rule-buy
  alerted_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.dip_alert_state enable row level security;
revoke all on public.dip_alert_state from anon, authenticated;
alter table public.dip_alert_state add column if not exists streak int not null default 1;

-- One account value per day (daily sync), for progress over time. Service role only.
create table if not exists public.portfolio_snapshots (
  portfolio_id uuid references public.portfolios on delete cascade not null,
  taken_on date not null,
  total_value decimal not null,
  cash decimal not null,
  net_deposits decimal not null,
  created_at timestamptz not null default now(),
  primary key (portfolio_id, taken_on)
);
alter table public.portfolio_snapshots enable row level security;
revoke all on public.portfolio_snapshots from anon, authenticated;

-- The Telegram bot's memory of the conversation (service role only; rows older than 30 days are deleted).
create table if not exists public.telegram_messages (
  chat_id text not null,
  message_id bigint not null,
  role text not null check (role in ('user', 'bot')),
  body text not null,
  created_at timestamptz not null default now(),
  primary key (chat_id, message_id)
);
create index if not exists telegram_messages_recent_idx on public.telegram_messages (chat_id, created_at desc);
alter table public.telegram_messages enable row level security;
revoke all on public.telegram_messages from anon, authenticated;

-- Every Telegram BUY label (one per company per 3 months), for the scorecard. Service role only.
create table if not exists public.buy_signals (
  ticker text not null,
  signaled_on date not null,
  name text not null,
  price decimal not null,
  created_at timestamptz not null default now(),
  primary key (ticker, signaled_on)
);
alter table public.buy_signals enable row level security;
revoke all on public.buy_signals from anon, authenticated;
