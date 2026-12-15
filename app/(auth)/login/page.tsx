import { Suspense } from "react";
import Link from "next/link";
import LoginForm from "@/app/components/LoginForm";

export const metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--background)] px-6">
      <div className="mb-8 text-center">
        <Link href="/" className="text-2xl font-bold text-[var(--foreground)]">
          Sundeas
        </Link>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Sign in to track your portfolio and learn how to invest
        </p>
      </div>

      <Suspense>
        <LoginForm />
      </Suspense>

      <p className="mt-8 max-w-xs text-center text-xs text-[var(--muted)]">
        By signing in you agree that Sundeas provides educational content
        only — not financial advice.
      </p>
    </div>
  );
}
