/**
 * True when Supabase refused a new account because the email isn't in `allowed_emails`.
 * Depending on the sign-in method it passes on the trigger's own text or a generic one.
 */
export function isSignupRefused(message: string | null | undefined): boolean {
  return /signup_not_approved|saving new user/i.test(message ?? "");
}
