import Link from "next/link";
import Logo from "@/app/components/Logo";
import ThemeToggle from "@/app/components/ThemeToggle";
import LoginForm from "@/app/components/LoginForm";

export const metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  // Only same-site paths, so the link can't bounce people to another site after sign-in.
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[var(--background)] px-6">
      <ThemeToggle className="absolute right-6 top-6" />
      <div className="mb-8 text-center">
        <Link href="/" className="inline-block" aria-label="Sundeas — home">
          <Logo size="lg" />
        </Link>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Sign in to track your portfolio and learn how to invest
        </p>
      </div>

      <LoginForm next={safeNext} />

      <p className="mt-8 max-w-xs text-center text-xs text-[var(--muted)]">
        By signing in you agree that Sundeas provides educational content
        only — not financial advice.
      </p>
    </div>
  );
}
