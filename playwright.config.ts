import { defineConfig, devices } from "@playwright/test";
import fs from "node:fs";

/**
 * Responsive / mobile checks. Every test runs at phone, small-phone, tablet and desktop sizes.
 *
 *   npm run test:e2e                                   # builds + serves locally on :3123
 *   E2E_BASE_URL=https://sundeas.com npm run test:e2e  # against a deployed site
 *
 * Signed-in pages (portfolio, settings) also run when e2e/.auth/user.json exists — see e2e/README.md.
 */
const PORT = 3123;
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;
export const AUTH_FILE = "e2e/.auth/user.json";
// The saved session holds cookies for the deployed site, so it only applies with E2E_BASE_URL.
const hasAuth = fs.existsSync(AUTH_FILE) && !!process.env.E2E_BASE_URL;

const sizes = [
  { name: "phone-small", use: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { name: "phone", use: { ...devices["Pixel 7"] } },
  { name: "tablet", use: { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
];

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : [["list"], ["html", { open: "never" }]],
  use: { baseURL, trace: "retain-on-failure" },
  projects: sizes.map((s) => ({
    name: s.name,
    use: { ...s.use, browserName: "chromium" as const, storageState: hasAuth ? AUTH_FILE : undefined },
  })),
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `npm run build && npx next start -p ${PORT}`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 240_000,
      },
});
