import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { AUTH_FILE } from "../playwright.config";
import { expectResponsive } from "./helpers";

const PUBLIC_PAGES = [
  { path: "/", heading: /explained every morning/i },
  { path: "/login", heading: null },
  { path: "/disclaimer", heading: /disclaimer/i },
];

test.describe("public pages", () => {
  test.use({ storageState: { cookies: [], origins: [] } }); // always signed out

  for (const { path, heading } of PUBLIC_PAGES) {
    for (const scheme of ["light", "dark"] as const) {
      test(`${path} fits the screen (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        if (heading) await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
        await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
        await expectResponsive(page);
      });
    }
  }

  test("homepage header shows the logo and both calls to action", async ({ page }) => {
    await page.goto("/");
    const header = page.locator("header");
    const logoText = header.getByText("sundeas", { exact: true }).filter({ visible: true });
    await expect(logoText).toBeVisible();
    await expect(header.getByRole("link", { name: "Sign in" })).toBeVisible();
    await expect(header.getByRole("link", { name: "Get started" })).toBeVisible();
    // The header stays a single row: the logo and the button share a baseline.
    const logo = await logoText.boundingBox();
    const cta = await header.getByRole("link", { name: "Get started" }).boundingBox();
    expect(Math.abs(logo!.y + logo!.height / 2 - (cta!.y + cta!.height / 2))).toBeLessThan(12);
  });

  test("primary buttons are comfortably tappable on touch screens", async ({ page, isMobile }) => {
    test.skip(!isMobile, "touch sizes only");
    await page.goto("/");
    for (const name of ["Get started free →", "See how it works"]) {
      const box = await page.getByRole("link", { name }).first().boundingBox();
      expect(box!.height, `${name} height`).toBeGreaterThanOrEqual(44);
    }
  });

  test("theme switch changes and remembers the theme", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/login"); // the switch is visible at every size here
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-theme", "light");

    await page.getByRole("button", { name: "Dark theme" }).click();
    await expect(html).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "dark");

    await page.getByRole("button", { name: "Use system theme" }).click();
    await expect(html).toHaveAttribute("data-theme", "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html).toHaveAttribute("data-theme", "dark"); // follows the OS live
  });

  test("signed-in pages send signed-out visitors to sign in", async ({ page }) => {
    for (const path of ["/portfolio", "/settings", "/dashboard", "/charts", "/dip-finder"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
  });
});

test.describe("signed-in pages", () => {
  test.skip(
    !fs.existsSync(AUTH_FILE) || !process.env.E2E_BASE_URL,
    `needs a saved session in ${AUTH_FILE} and E2E_BASE_URL (see e2e/README.md)`
  );

  for (const path of ["/dashboard", "/settings"]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`${path} fits the screen (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        await expect(page).toHaveURL(new RegExp(path));
        await expectResponsive(page);
      });
    }
  }

  test("app header keeps the nav usable on every size", async ({ page }) => {
    await page.goto("/dashboard");
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Dashboard" })).toBeInViewport();
    await expect(nav.getByRole("link", { name: "Settings" })).toBeInViewport();
    await expect(page.getByRole("button", { name: /sign out/i })).toBeInViewport();
  });

  test("/portfolio forwards to the dashboard", async ({ page }) => {
    await page.goto("/portfolio");
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
