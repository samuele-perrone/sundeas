import Link from "next/link";
import Logo from "@/app/components/Logo";
import ThemeToggle from "@/app/components/ThemeToggle";
import LoginForm from "@/app/components/LoginForm";

export const metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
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

      {error && (
        <p role="alert" className="mb-4 max-w-sm text-center text-sm text-red-600 dark:text-red-400">
          {error === "not-approved"
            ? "This email isn't approved yet. Sundeas is invite only for now."
            : "Sign-in didn't work. The link may have expired, so please try again."}
        </p>
      )}

      <LoginForm next={safeNext} />

      <p className="mt-8 max-w-xs text-center text-xs text-[var(--muted)]">
        Sundeas is invite only for now. By signing in you agree that Sundeas provides educational content
        only — not financial advice.
      </p>
    </div>
  );
}
