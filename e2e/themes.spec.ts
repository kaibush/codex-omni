import { expect, test } from "@playwright/test";
import path from "node:path";
import { createChatSession, ensureWorkspace } from "./helpers";

const screenshotDir = process.env.THEME_SCREENSHOT_DIR?.trim() || "";

async function maybeShot(page: import("@playwright/test").Page, name: string) {
  if (!screenshotDir) return;
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: false });
}

test.describe("multi-theme studio switching", () => {
  test("switches between Studio, Spatial Glass, Tactical HUD, and Zen Paper cleanly", async ({
    page
  }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await ensureWorkspace(page);
    await createChatSession(page);

    // Visit Home so we see all 4 bespoke Home layouts!
    await page.goto("/");
    await expect(page.getByRole("button", { name: "切换主题" })).toBeVisible();

    // Open Theme Studio popover
    await page.getByRole("button", { name: "切换主题" }).click();
    await expect(page.locator('[data-theme-card="aurora"]')).toBeVisible();
    await page.waitForTimeout(240);
    await maybeShot(page, "theme-switcher-popover.png");

    // 1. Switch to Spatial Glass (Dark)
    await page.getByRole("radio", { name: "深色" }).click();
    await page.locator('[data-theme-card="aurora"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("aurora");
    await expect(page.getByText("SPATIAL GLASS WORKSPACE")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    await maybeShot(page, "theme-aurora-dark.png");

    // 2. Switch to Tactical HUD (Dark)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.locator('[data-theme-card="cyber"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("cyber");
    await expect(page.getByText("OMNI // TACTICAL DECK")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    await maybeShot(page, "theme-cyber-dark.png");

    // 3. Switch to Zen Paper (Light)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.getByRole("radio", { name: "浅色" }).click();
    await page.locator('[data-theme-card="zen"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("zen");
    await expect(page.getByText("静谧纸墨 · 专注工作台")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    await maybeShot(page, "theme-zen-light.png");

    // 4. Switch to Floating Dock OS (Dark — NO left sidebar, bottom macOS Dock!)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.getByRole("radio", { name: "深色" }).click();
    await page.locator('[data-theme-card="dock"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("dock");
    await expect(page.getByRole("navigation", { name: "灵动桌面 Dock" })).toBeVisible();
    await expect(page.locator(".workspace-sidebar")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(380);
    await maybeShot(page, "theme-dock-dark.png");

    // 5. Switch to Top-Nav Command Bar (Light — NO left sidebar, top global horizontal tabs!)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.getByRole("radio", { name: "浅色" }).click();
    await page.locator('[data-theme-card="topbar"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("topbar");
    await expect(page.getByRole("banner", { name: "顶部全局工作台导航" })).toBeVisible();
    await expect(page.locator(".workspace-sidebar")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(620);
    await maybeShot(page, "theme-topbar-light.png");

    // 6. Switch to Right-Rail Bento Cockpit (Dark — REVERSED right sidebar!)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.getByRole("radio", { name: "深色" }).click();
    await page.locator('[data-theme-card="bento"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("bento");
    await expect(page.getByText("RIGHT-RAIL COCKPIT")).toBeVisible();
    const flexDir = await page
      .locator(".workspace-shell")
      .evaluate((el) => getComputedStyle(el).flexDirection);
    expect(flexDir).toBe("row-reverse");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(380);
    await maybeShot(page, "theme-bento-dark.png");

    // 7. Switch back to Studio
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.locator('[data-theme-card="studio"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("studio");

    expect(errors).toEqual([]);
  });
});
