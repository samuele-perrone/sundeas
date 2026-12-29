import Link from "next/link";
import Logo from "@/app/components/Logo";
import ThemeToggle from "@/app/components/ThemeToggle";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata = { alternates: { canonical: "/" } };

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    { "@type": "WebSite", name: SITE_NAME, url: SITE_URL, description: SITE_DESCRIPTION, inLanguage: "en-GB" },
  ],
};

const steps = [
  {
    step: "01",
    title: "Connect your portfolio",
    body: "Add a read-only Trading 212 API key, enter your holdings by hand, or just watch a ticker. Sundeas can never trade or move your money.",
  },
  {
    step: "02",
    title: "We follow the news for you",
    body: "Every morning we gather news and price trends for each holding. For ETFs like VWRP we look inside the fund, at its biggest companies.",
  },
  {
    step: "03",
    title: "Read your daily briefing",
    body: "A plain-English briefing in the app and in your inbox: what moved, what it means for your mix, and what to look into next.",
  },
];

const features = [
  {
    title: "Market context",
    body: "What happened this week that actually matters to what you own, grounded in real news rather than generic commentary.",
  },
  {
    title: "News behind your ETFs",
    body: "Stories on a fund's largest companies, each tagged with its weight (“Apple ≈4% of fund”) so you can see how much it really moves you.",
  },
  {
    title: "A signal per holding",
    body: "An educational read on every position (looking better, steady or looking worse), based on its recent news and price trend, with the reason in a line.",
  },
  {
    title: "Risk & concentration",
    body: "Spot when one fund, sector or currency dominates your portfolio, and what that means in a downturn.",
  },
  {
    title: "Ideas to research",
    body: "Gaps in your mix, like bonds or emerging markets, each with a real UK-listed ETF you can look up on Trading 212.",
  },
  {
    title: "In your inbox",
    body: "The same briefing by email every morning, so you never need to open the app to stay on top of things.",
  },
];

export default function Home() {
  return (
    <div className="flex flex-col min-h-full">
      {/* Nav */}
      <header className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--surface)]/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4">
          <Logo size="sm" className="sm:hidden" />
          <Logo size="md" className="hidden sm:inline-flex" />
          <div className="flex items-center gap-3 sm:gap-4">
            <ThemeToggle className="hidden sm:inline-flex" />
            <Link href="/login" className="inline-block py-2 text-sm font-medium text-[var(--muted)] hover:text-[var(--foreground)]">
              Sign in
            </Link>
            <Link
              href="/login"
              className="whitespace-nowrap rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 sm:px-5"
            >
              Get started
            </Link>
          </div>
        </div>
      </header>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <main className="flex flex-col flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-b from-[var(--surface)] to-[var(--background)]" />
          <div className="relative mx-auto flex max-w-5xl flex-col items-center gap-7 px-6 py-28 text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 text-xs font-medium text-[var(--muted)] shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              Invite only · Free · Works with Trading 212
            </div>

            <h1 className="max-w-3xl text-5xl font-bold leading-[1.1] tracking-tight text-[var(--foreground)] sm:text-6xl">
              Your portfolio,{" "}
              <span className="text-[var(--accent)]">explained every morning</span>
            </h1>

            <p className="max-w-xl text-lg leading-relaxed text-[var(--muted)]">
              Sundeas follows the news behind everything you own, even the companies inside your ETFs,
              and turns it into a plain-English briefing with a signal for each holding and ideas to research.
            </p>

            <div className="flex flex-col items-center gap-3 sm:flex-row">
              <Link
                href="/login"
                className="rounded-full bg-[var(--accent)] px-8 py-3.5 text-base font-semibold text-white shadow-md transition-opacity hover:opacity-90"
              >
                Get started free →
              </Link>
              <a
                href="#how-it-works"
                className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-8 py-3.5 text-base font-semibold text-[var(--foreground)] transition-colors hover:border-[var(--muted)]"
              >
                See how it works
              </a>
            </div>

            <p className="text-xs text-[var(--muted)]">
              Read-only &nbsp;·&nbsp; Educational, not financial advice &nbsp;·&nbsp; Set up in 2 minutes
            </p>
          </div>
        </section>

        {/* Audience strip */}
        <section className="border-y border-[var(--border)] bg-[var(--surface)]">
          <div className="mx-auto max-w-5xl px-6 py-5">
            <p className="text-center text-sm text-[var(--muted)]">
              Built for{" "}
              <span className="font-semibold text-[var(--foreground)]">UK investors with a few ETFs or shares</span>{" "}
              who want to know what&apos;s moving them, without reading the financial press every day.
            </p>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="scroll-mt-20 bg-[var(--background)]">
          <div className="mx-auto max-w-5xl px-6 py-24">
            <div className="mb-14 text-center">
              <h2 className="text-3xl font-bold tracking-tight text-[var(--foreground)]">How it works</h2>
              <p className="mt-3 text-[var(--muted)]">Connect once. Get a briefing every morning.</p>
            </div>
            <div className="grid gap-6 sm:grid-cols-3">
              {steps.map(({ step, title, body }) => (
                <div
                  key={step}
                  className="flex flex-col gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-sm"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)]/10 text-sm font-bold text-[var(--accent)]">
                    {step}
                  </span>
                  <h3 className="text-lg font-semibold text-[var(--foreground)]">{title}</h3>
                  <p className="text-sm leading-relaxed text-[var(--muted)]">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* What's in your briefing */}
        <section className="border-t border-[var(--border)] bg-[var(--surface)]">
          <div className="mx-auto max-w-5xl px-6 py-24">
            <div className="mb-14 text-center">
              <h2 className="text-3xl font-bold tracking-tight text-[var(--foreground)]">
                What&apos;s in your briefing
              </h2>
              <p className="mt-3 mx-auto max-w-md text-[var(--muted)]">
                Written for your holdings specifically, from that morning&apos;s news and prices.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {features.map(({ title, body }) => (
                <div key={title} className="flex flex-col gap-2 rounded-xl border border-[var(--border)] p-6">
                  <h3 className="text-base font-semibold text-[var(--foreground)]">{title}</h3>
                  <p className="text-sm leading-relaxed text-[var(--muted)]">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Trust strip */}
        <section className="border-t border-[var(--border)] bg-[var(--background)]">
          <div className="mx-auto max-w-5xl px-6 py-14">
            <div className="grid gap-8 text-center sm:grid-cols-3">
              {[
                { stat: "Read-only", label: "We never touch your money or place trades on your behalf" },
                { stat: "Not advice", label: "Briefings are educational information, not personalised financial advice" },
                { stat: "Free to use", label: "No fees and no card needed to get started" },
              ].map(({ stat, label }) => (
                <div key={stat} className="flex flex-col gap-2">
                  <span className="text-xl font-bold text-[var(--accent)]">{stat}</span>
                  <span className="text-sm text-[var(--muted)]">{label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="border-t border-[var(--border)] bg-[var(--accent)]">
          <div className="mx-auto flex max-w-5xl flex-col items-center gap-6 px-6 py-24 text-center">
            <h2 className="text-3xl font-bold text-white">See what&apos;s moving your portfolio</h2>
            <p className="max-w-md text-base leading-relaxed text-white/80">
              Connect Trading 212 or add your holdings, and your first briefing arrives the next morning.
            </p>
            <Link
              href="/login"
              className="rounded-full bg-white px-8 py-3.5 text-base font-semibold text-[#1e3a8a] shadow-md transition-opacity hover:opacity-90"
            >
              Get started free →
            </Link>
            <p className="text-xs text-white/70">Read-only access. We can never trade or move money.</p>
          </div>
        </section>

        {/* Disclaimer */}
        <section className="border-t border-[var(--border)] bg-[var(--surface)]">
          <div className="mx-auto max-w-5xl px-6 py-8">
            <p className="text-center text-xs leading-relaxed text-[var(--muted)]">
              Sundeas provides educational content and general information only. Nothing on this platform
              constitutes personalised financial advice. Past performance is not a guarantee of future results. You
              are responsible for your own investment decisions. Please do your own research or consult a qualified
              financial adviser before investing.
            </p>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-xs text-[var(--muted)]">
          <span>© 2026 Sundeas</span>
          <ThemeToggle className="sm:hidden" />
          <Link href="/disclaimer" className="inline-block py-1.5 underline hover:text-[var(--foreground)]">
            Disclaimer — not financial advice
          </Link>
        </div>
      </footer>
    </div>
  );
}
