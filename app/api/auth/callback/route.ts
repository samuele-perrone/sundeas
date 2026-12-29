import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const requested = searchParams.get('next') ?? '/dashboard'
  // Only same-site paths: "@evil.com" or "//evil.com" would otherwise redirect off-site after sign-in.
  const next = requested.startsWith('/') && !requested.startsWith('//') ? requested : '/dashboard'

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`)
    }
  }

  // Unapproved emails are refused by the database trigger, which Supabase reports as this generic error.
  const refused = searchParams.get('error_description')?.includes('saving new user')
  return NextResponse.redirect(`${origin}/login?error=${refused ? 'not-approved' : 'failed'}`)
}
