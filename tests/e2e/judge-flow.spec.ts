import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.beforeEach(async ({ request }) => {
  await request.post("/api/demo/reset", { data: {} });
});

test("judge flow: intake, correct UTR, call 1930, ack unlock, sanitized reporting", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 980 });
  await page.goto("/");
  await expect(page.getByTestId("keyless-banner")).toBeVisible();
  await page.getByTestId("sample-chip-upi-phishing").click();
  await page.getByTestId("intake-submit").click();
  await expect(page.getByTestId("phase1-teleprompter")).toBeVisible();
  await expect(page.getByTestId("teleprompter-bank")).toContainText("HDFC");
  await expect(page.getByTestId("teleprompter-amount")).toContainText("45,000");
  await expect(page.getByTestId("utr-guard")).toContainText("UTR verified");

  await page.getByTestId("demo-load").click();
  await expect(page.getByTestId("utr-guard")).toContainText("export locked");
  await page.evaluate(() => {
    const target = document.querySelector('[data-testid="phase1-teleprompter"]');
    if (target) window.scrollTo({ top: window.scrollY + target.getBoundingClientRect().top - 250, behavior: "instant" });
  });
  await page.waitForTimeout(150);
  await page.screenshot({ path: "docs/screenshots/desktop-phase1.png" });
  const transaction = page.locator('[data-testid^="txn-"]').nth(1);
  await transaction.getByTestId(/utr-slot-/).last().click();
  await expect(transaction.getByTestId("utr-keypad")).toBeVisible();
  await transaction.getByTestId("utr-keypad").getByRole("button", { name: "1", exact: true }).click();
  await expect(page.getByTestId("utr-guard")).toContainText("UTR verified");
  await expect(page.getByTestId("phase1-teleprompter")).toContainText("Call 1930");

  await page.getByTestId("ack-input").fill("31904567891234");
  await page.getByTestId("ack-submit").click();
  await expect(page.getByTestId("ack-unlock-stamp")).toBeVisible();
  await page.getByTestId("ncpr-tab-suspect").click();
  await expect(page.getByTestId("ncpr-tab-suspect")).toContainText("Suspect Details");
  await expect(page.getByTestId("ncpr-tab-suspect")).toHaveCSS("background-color", "rgb(16, 42, 67)");
  const block = page.locator("pre").filter({ hasText: "Suspect" }).first();
  await expect(block).toBeVisible();
  await expect(block).not.toContainText(/[@#%$]/);
  await expect(page.getByTestId("ncpr-copy")).toBeEnabled();
  await expect(page.getByTestId("rbi-copy")).toBeEnabled();
  await expect(page.getByTestId("dossier-print")).toBeEnabled();
  await page.getByTestId("deadline-3wd").evaluate((element) => {
    window.scrollTo({ top: window.scrollY + element.getBoundingClientRect().top - 400, behavior: "instant" });
  });
  await page.waitForTimeout(150);
  await page.screenshot({ path: "docs/screenshots/desktop-phase2.png" });
});

test("high-value demo displays e-Zero FIR badge", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("demo-load-high-value").click();
  await page.getByTestId("phase2-override").locator("input").check();
  await expect(page.getByTestId("ezero-badge")).toBeVisible();
  await expect(page.getByTestId("dossier-print")).toBeEnabled();
  await page.getByTestId("ezero-badge").evaluate((element) => {
    window.scrollTo({ top: window.scrollY + element.getBoundingClientRect().top - 330, behavior: "instant" });
  });
  await page.waitForTimeout(150);
  await page.screenshot({ path: "docs/screenshots/mobile-high-value.png" });
});

test("demo override cannot bypass an invalid UTR export lock", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("demo-load").click();
  await page.getByTestId("phase2-override").locator("input").check();
  await expect(page.getByTestId("phase2-locked")).toBeHidden();
  await expect(page.getByTestId("dossier-print")).toBeDisabled();
});

test("UTR replay invokes the browser speech synthesis API", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("demo-load").click();
  await page.evaluate(() => {
    const synthesis = window.speechSynthesis as SpeechSynthesis & { __calls?: number };
    const original = synthesis.speak.bind(synthesis);
    synthesis.__calls = 0;
    synthesis.speak = (utterance) => { synthesis.__calls = (synthesis.__calls ?? 0) + 1; original(utterance); };
  });
  await page.getByTestId("utr-replay").click();
  const calls = await page.evaluate(() => (window.speechSynthesis as SpeechSynthesis & { __calls?: number }).__calls ?? 0);
  expect(calls).toBe(1);
});

test("reflows at 360px without horizontal scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page.getByTestId("demo-load").click();
  const widths = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
  expect(widths.content).toBeLessThanOrEqual(widths.viewport);
  await expect(page.getByTestId("utr-guard")).toBeVisible();
});

test("a11y scan for the initial key-less page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("keyless-banner")).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
});
