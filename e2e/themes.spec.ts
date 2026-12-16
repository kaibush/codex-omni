import { expect, test } from "@playwright/test";
import path from "node:path";
import { createChatSession, ensureWorkspace } from "./helpers";

const screenshotDir = process.env.THEME_SCREENSHOT_DIR?.trim() || "";

async function maybeShot(page: import("@playwright/test").Page, name: string) {
  if (!screenshotDir) return;
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: false });
}

const ALL_20_THEMES = [
  "studio",
  "dock",
  "topbar",
  "bento",
  "aurora",
  "cyber",
  "zen",
  "brutalist",
  "clay",
  "vaporwave",
  "crt-amber",
  "obsidian-gold",
  "neon-tokyo",
  "cosmos",
  "liquid-prism",
  "matcha",
  "sakura",
  "ocean",
  "swiss-print",
  "solar"
] as const;

test.describe("20-theme studio switching & iOS mobile overflow gate", () => {
  test("opens 20-theme Studio dialog and showcases flagship layouts", async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await ensureWorkspace(page);
    await createChatSession(page);

    await page.goto("/");
    await expect(page.getByRole("button", { name: "切换主题" })).toBeVisible();

    // Open Theme Switcher popover -> launch full 20-Theme Studio dialog
    await page.getByRole("button", { name: "切换主题" }).click();
    await expect(page.getByRole("button", { name: /展开 20 套主题工坊/ })).toBeVisible();
    await page.getByRole("button", { name: /展开 20 套主题工坊/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("[data-theme-card]")).toHaveCount(20);
    await page.waitForTimeout(260);
    await maybeShot(page, "theme-studio-20-dialog.png");
    await page.keyboard.press("Escape");

    // 1. Neo-Brutalism (Light + Topbar + Poster Home)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.getByRole("radio", { name: "浅色" }).click();
    await page.locator('[data-theme-card="brutalist"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("brutalist");
    await expect(page.getByText("ISSUE // OMNI WORKSPACE")).toBeVisible();
    await expect(page.getByRole("banner", { name: "顶部全局工作台导航" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    await maybeShot(page, "theme-brutalist-light.png");

    // 2. Midnight Cosmos (Dark + Dock + Orbital Bridge Home)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.getByRole("radio", { name: "深色" }).click();
    await page.locator('[data-theme-card="cosmos"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("cosmos");
    await expect(page.getByText("ORBITAL BRIDGE")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "灵动桌面 Dock" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    await maybeShot(page, "theme-cosmos-dark.png");

    // 3. Synthwave 84 Vaporwave (Dark + Dock)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.locator('[data-theme-card="vaporwave"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("vaporwave");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    await maybeShot(page, "theme-vaporwave-dark.png");

    // 4. Art Deco Obsidian Gold (Dark + Right-Rail Reversed Cockpit)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.locator('[data-theme-card="obsidian-gold"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("obsidian-gold");
    const flexDir = await page
      .locator(".workspace-shell")
      .evaluate((el) => getComputedStyle(el).flexDirection);
    expect(flexDir).toBe("row-reverse");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    await maybeShot(page, "theme-obsidian-gold-dark.png");

    // 5. Soft Claymorphism (Light)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.getByRole("radio", { name: "浅色" }).click();
    await page.locator('[data-theme-card="clay"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("clay");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    await maybeShot(page, "theme-clay-light.png");

    // 6. Sakura Mist (Light — live drifting 3D cherry blossom petals)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.locator('[data-theme-card="sakura"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("sakura");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await maybeShot(page, "theme-sakura-light.png");

    // 7. Liquid Prism (Dark — live holographic rotating conic halo inside active Chat!)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.getByRole("radio", { name: "深色" }).click();
    await page.locator('[data-theme-card="liquid-prism"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("liquid-prism");
    await page.keyboard.press("Escape");
    // Enter project chat stage to verify live canvas + holographic composer!
    const firstProj = page.getByRole("button", { name: /E2E Project/ }).first();
    if (await firstProj.isVisible()) {
      await firstProj.click();
      await page.waitForTimeout(700);
      await maybeShot(page, "theme-liquid-prism-chat.png");
    }

    // Reset back to studio
    await page.goto("/");
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.locator('[data-theme-card="studio"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("studio");

    expect(errors).toEqual([]);
  });

  test("iOS portrait (375x812) has ZERO horizontal overflow across all 20 themes on Home", async ({
    browser
  }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");
    const setup = page.getByRole("heading", { name: "创建管理员" });
    const login = page.getByRole("heading", { name: "进入工作台" });
    await expect(setup.or(login)).toBeVisible();
    if (await setup.isVisible()) {
      await page.getByLabel("账户").fill("admin");
      await page.getByLabel("密码", { exact: true }).fill("password12");
      await page.getByLabel("确认密码").fill("password12");
      await page.getByRole("button", { name: "创建并登录" }).click();
    } else {
      await page.getByLabel("账户").fill("admin");
      await page.getByLabel("密码", { exact: true }).fill("password12");
      await page.getByRole("button", { name: "登录" }).click();
    }
    await expect(page.locator(".workspace-shell")).toBeVisible();
    await createChatSession(page);
    await page.goto("/");
    await expect(page.locator(".workspace-shell")).toBeVisible();

    const mobileShots = new Set(["topbar", "bento", "brutalist", "cosmos", "dock"]);

    for (const themeId of ALL_20_THEMES) {
      await page.evaluate((id) => {
        localStorage.setItem("codex-omni-ui-theme", id);
      }, themeId);
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
        .toBe(themeId);
      await page.waitForTimeout(260);

      const metrics = await page.evaluate(() => {
        const vw = window.innerWidth;
        const docOverflow = document.documentElement.scrollWidth - vw;
        const bodyOverflow = document.body.scrollWidth - vw;
        const mainEl = document.querySelector(".workspace-main") as HTMLElement | null;
        const mainOverflow = mainEl ? mainEl.scrollWidth - mainEl.clientWidth : 0;

        // Check primary vertical Home scroll container (direct child of .workspace-main)
        const homeScroll = mainEl
          ? (Array.from(mainEl.children).find((child) => {
              const style = getComputedStyle(child);
              return style.overflowY === "auto" || style.overflowY === "scroll";
            }) as HTMLElement | undefined)
          : undefined;
        const homeOverflow = homeScroll ? homeScroll.scrollWidth - homeScroll.clientWidth : 0;

        // Check header never sticks outside viewport
        const header = document.querySelector(
          ".workspace-header, header[aria-label='顶部全局工作台导航']"
        ) as HTMLElement | null;
        const headerRect = header?.getBoundingClientRect();
        const headerRightOver = headerRect ? Math.ceil(headerRect.right - vw) : 0;

        return {
          vw,
          docOverflow,
          bodyOverflow,
          mainOverflow,
          homeOverflow,
          headerRightOver
        };
      });

      expect(
        metrics.docOverflow,
        `[${themeId}] documentElement horizontal overflow`
      ).toBeLessThanOrEqual(0);
      expect(
        metrics.bodyOverflow,
        `[${themeId}] body horizontal overflow`
      ).toBeLessThanOrEqual(0);
      expect(
        metrics.mainOverflow,
        `[${themeId}] .workspace-main horizontal overflow`
      ).toBeLessThanOrEqual(0);
      expect(
        metrics.homeOverflow,
        `[${themeId}] Home scroll container horizontal overflow`
      ).toBeLessThanOrEqual(0);
      expect(
        metrics.headerRightOver,
        `[${themeId}] header overflows right edge`
      ).toBeLessThanOrEqual(0);

      if (mobileShots.has(themeId)) {
        await maybeShot(page, `ios-home-${themeId}.png`);
      }
    }

    await context.close();
    expect(errors).toEqual([]);
  });
});
