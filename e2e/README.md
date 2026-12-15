# Responsive tests (Playwright)

Every test runs at four sizes: small phone (360px), phone (Pixel 7), tablet (768px) and desktop (1280px),
in light and dark mode. Each page is checked for:

- no sideways scrolling, and nothing poking out past the screen edge
- buttons, inputs and standalone links at least 24×24px (WCAG 2.5.8); main buttons 44px tall on touch screens
- no text smaller than 10px
- the theme switch working and being remembered, and signed-in pages redirecting when signed out

## Run

```bash
npm run test:e2e                                   # builds and serves the app on :3123, then tests it
E2E_BASE_URL=https://sundeas.com npm run test:e2e  # test the live site instead
npm run test:e2e:ui                                # interactive runner
npx playwright show-report                         # last HTML report
```

## Signed-in pages (dashboard, settings)

Sign-in is by magic link or Google, so the tests reuse a saved session. Create one once (it expires
with the Supabase session, so redo it if those tests start failing on a redirect to /login):

```bash
npx playwright codegen https://sundeas.com/login --save-storage=e2e/.auth/user.json
# sign in with the EMAIL MAGIC LINK in the window that opens (Google blocks sign-in from
# automated browsers), open the link from your email in that same window, wait for the
# dashboard, then close the window
E2E_BASE_URL=https://sundeas.com npm run test:e2e
```

`e2e/.auth/` is git-ignored: it holds a real login cookie, never commit it.
Without that file, or without `E2E_BASE_URL`, the signed-in tests are skipped, not failed (the saved
cookies only work on the site they were saved from).
