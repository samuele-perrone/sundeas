import { expect, type Page } from "@playwright/test";

/** The page never scrolls sideways, and no visible element pokes out past the right edge. */
export async function expectNoHorizontalOverflow(page: Page) {
  const result = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const offenders: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none" || style.position === "fixed") continue;
      // Content inside a deliberate horizontal scroller is fine.
      if (el.closest("[class*='overflow-x-auto']") && !el.matches("[class*='overflow-x-auto']")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 1) {
        const id = el.id ? `#${el.id}` : "";
        const cls = typeof el.className === "string" ? `.${el.className.trim().split(/\s+/).slice(0, 3).join(".")}` : "";
        offenders.push(`${el.tagName.toLowerCase()}${id}${cls} (right edge ${Math.round(r.right)}px > ${vw}px)`);
      }
    }
    return { scrollWidth: document.documentElement.scrollWidth, vw, offenders: offenders.slice(0, 10) };
  });
  expect(result.offenders, "elements overflowing the viewport").toEqual([]);
  expect(result.scrollWidth, "page scroll width").toBeLessThanOrEqual(result.vw);
}

/**
 * Buttons, inputs and standalone links are big enough to tap (WCAG 2.5.8: at least 24×24 CSS px).
 * Links inside running text are exempt, as the guideline allows.
 */
export async function expectTappableTargets(page: Page, min = 24) {
  const small = await page.evaluate((min) => {
    // A link that sits inside running text (WCAG exempts these from the target-size rule).
    function isInlineTextLink(a: HTMLElement) {
      if (getComputedStyle(a).display !== "inline") return false;
      const parent = a.parentElement;
      return !!parent && Array.from(parent.childNodes).some((n) => n !== a && n.nodeType === 3 && /\w/.test(n.textContent ?? ""));
    }
    const els = Array.from(
      document.querySelectorAll<HTMLElement>("button, input:not([type=hidden]), select, textarea, a[href]")
    );
    return els
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false; // not rendered
        if (el.tagName === "A" && isInlineTextLink(el)) return false; // link inside a sentence
        return r.width < min || r.height < min;
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        const label = (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 40);
        return `${el.tagName.toLowerCase()} "${label}" ${Math.round(r.width)}×${Math.round(r.height)}`;
      });
  }, min);
  expect(small, `interactive elements smaller than ${min}px`).toEqual([]);
}

/** Body text stays readable on small screens (no text under 10px). */
export async function expectReadableText(page: Page, min = 10) {
  const tiny = await page.evaluate((min) => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.textContent?.trim();
      const el = node.parentElement;
      if (!text || !el || el.closest(".sr-only, script, style")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < min) out.push(`"${text.slice(0, 30)}" at ${size}px`);
    }
    return out.slice(0, 10);
  }, min);
  expect(tiny, `text smaller than ${min}px`).toEqual([]);
}

export async function expectResponsive(page: Page) {
  await expectNoHorizontalOverflow(page);
  await expectTappableTargets(page);
  await expectReadableText(page);
}
