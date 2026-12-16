import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import SignOutButton from "@/app/components/SignOutButton";
import AppFooter from "@/app/components/AppFooter";
import Link from "next/link";
import Logo from "@/app/components/Logo";
import ThemeToggle from "@/app/components/ThemeToggle";

// Signed-in pages: keep them out of search results.
export const metadata = { robots: { index: false, follow: false } };

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/settings", label: "Settings" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // Dip finder (/dip-finder) is a testing feature: only superadmins see the link (the page itself 404s for others).
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const nav = profile?.role === "superadmin" ? [...NAV, { href: "/dip-finder", label: "Dip finder" }] : NAV;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)]">
      <header className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--surface)]/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1700px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-6 sm:py-4">
          <Link href="/dashboard" className="shrink-0" aria-label="Sundeas — dashboard">
            <Logo />
          </Link>

          <nav aria-label="Main" className="order-last -mx-3 flex w-full items-center gap-1 sm:order-none sm:mx-0 sm:w-auto sm:flex-1">
            {nav.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className="rounded-lg px-3 py-2 text-sm font-medium text-[var(--muted)] transition-colors hover:bg-[var(--background)] hover:text-[var(--foreground)]"
              >
                {label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-3 sm:ml-0 sm:gap-4">
            <ThemeToggle />
            <span className="hidden max-w-[16rem] truncate text-xs text-[var(--muted)] lg:block">
              {user.email}
            </span>
            <SignOutButton />
          </div>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        {children}
      </main>

      <AppFooter />
    </div>
  );
}
