import { expect, test } from "@playwright/test";
import path from "node:path";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";

const screenshotDir = process.env.THEME_SCREENSHOT_DIR?.trim() || "";

async function maybeShot(page: import("@playwright/test").Page, name: string) {
  if (!screenshotDir) return;
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: false });
}

const ALL_30_THEMES = [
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
  "solar",
  "matrix-core",
  "nordic-frost",
  "ink-shan",
  "rainy-lo-fi",
  "warp-hyper",
  "emerald-forest",
  "apple-vision",
  "vogue-noir",
  "arcade-8bit",
  "dune-sand"
] as const;

test.describe("30-theme studio, third-party plugin SDK & iOS overflow gate", () => {
  test("showcases Wave-2 flagship layouts and installs a live third-party JSON theme plugin", async ({
    page
  }) => {
    test.setTimeout(140_000);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await ensureWorkspace(page);
    await createChatSession(page);

    await page.goto("/");
    await expect(page.getByRole("button", { name: "切换主题" })).toBeVisible();

    // Open 30-Theme Studio dialog and verify all 30 built-in themes + plugin creator
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.getByRole("button", { name: /展开 30 套工坊/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("[data-theme-card]")).toHaveCount(30);

    // Open Plugin Creator panel inside Studio dialog & install a custom theme plugin live
    await dialog.getByRole("button", { name: /创作\/导入插件/ }).click();
    await expect(dialog.getByLabel("主题插件 JSON 清单")).toBeVisible();
    await dialog.getByRole("button", { name: /安装并立即启用/ }).click();
    await expect(dialog.getByText(/已安装并启用主题插件/)).toBeVisible();
    await expect(dialog.locator("[data-theme-card]")).toHaveCount(31);
    await page.waitForTimeout(260);
    await maybeShot(page, "theme-studio-30-plugins.png");
    await page.keyboard.press("Escape");

    // 1. Matrix Core (Dark — Command Split + Terminal OS Home + Matrix Rain + Bottom Status Bar)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.getByRole("radio", { name: "深色" }).click();
    await page.locator('[data-theme-card="matrix-core"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("matrix-core");
    await expect(page.getByText("OMNI_SHELL://KERNEL_V3")).toBeVisible();
    await expect(page.getByLabel("底部指令状态栏")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await maybeShot(page, "theme-matrix-core-dark.png");

    // Verify SQLite DB persistence survives clearing browser localStorage & full reload!
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("matrix-core");
    await expect(page.getByText("OMNI_SHELL://KERNEL_V3")).toBeVisible();

    // 2. Nordic Frost (Light — Zen Focus + Spatial Window Canvas + 3D Snowfall)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.getByRole("radio", { name: "浅色" }).click();
    await page.locator('[data-theme-card="nordic-frost"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("nordic-frost");
    await expect(page.getByText("SPATIAL WINDOW CANVAS")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await maybeShot(page, "theme-nordic-frost-light.png");

    // 3. Ink Wash (Light — Zen Focus + Editorial Monograph Gallery + Sumi-e Ink Clouds)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.locator('[data-theme-card="ink-shan"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("ink-shan");
    await expect(page.getByText("EXHIBITION PLATES")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await maybeShot(page, "theme-ink-shan-light.png");

    // 4. Rainy Lo-Fi (Dark — Dock + Spatial Canvas + Window Raindrops & Cafe Bokeh)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.getByRole("radio", { name: "深色" }).click();
    await page.locator('[data-theme-card="rainy-lo-fi"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("rainy-lo-fi");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await maybeShot(page, "theme-rainy-lofi-dark.png");

    // 5. Warp Hyperdrive (Dark — Command Split + Orbital Bridge + 3D Hyperdrive Tunnel)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.locator('[data-theme-card="warp-hyper"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("warp-hyper");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await maybeShot(page, "theme-warp-hyper-dark.png");

    // 6. Editorial Vogue Noir (Dark — Topbar + Luxury Magazine Monograph)
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.locator('[data-theme-card="vogue-noir"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("vogue-noir");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await maybeShot(page, "theme-vogue-noir-dark.png");

    // Reset back to studio
    await page.getByRole("button", { name: "切换主题" }).click();
    await page.locator('[data-theme-card="studio"]').click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
      .toBe("studio");

    expect(errors).toEqual([]);
  });

  test("iOS portrait (375x812) has ZERO horizontal overflow across all 30 themes on Home", async ({
    browser
  }) => {
    test.setTimeout(180_000);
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
    const { csrf } = await createChatSession(page);
    await page.goto("/");
    await expect(page.locator(".workspace-shell")).toBeVisible();

    const mobileShots = new Set(["matrix-core", "nordic-frost", "ink-shan"]);

    for (const themeId of ALL_30_THEMES) {
      await apiJson(page.request, "/api/appearance", {
        method: "PUT",
        csrf,
        data: { uiTheme: themeId }
      });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.dataset.uiTheme))
        .toBe(themeId);
      await page.waitForTimeout(240);

      const metrics = await page.evaluate(() => {
        const vw = window.innerWidth;
        const docOverflow = document.documentElement.scrollWidth - vw;
        const bodyOverflow = document.body.scrollWidth - vw;
        const mainEl = document.querySelector(".workspace-main") as HTMLElement | null;
        const mainOverflow = mainEl ? mainEl.scrollWidth - mainEl.clientWidth : 0;

        const homeScroll = mainEl
          ? (Array.from(mainEl.children).find((child) => {
              const style = getComputedStyle(child);
              return style.overflowY === "auto" || style.overflowY === "scroll";
            }) as HTMLElement | undefined)
          : undefined;
        const homeOverflow = homeScroll ? homeScroll.scrollWidth - homeScroll.clientWidth : 0;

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

    await apiJson(page.request, "/api/appearance", {
      method: "PUT",
      csrf,
      data: { themeMode: "light", uiTheme: "studio" }
    });

    await context.close();
    expect(errors).toEqual([]);
  });

  test("pluggable top bar customizer & iOS 1-tap mobile view strip work with zero overflow", async ({
    browser
  }) => {
    test.setTimeout(90_000);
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
    const { csrf, project, session } = await createChatSession(page);
    await apiJson(page.request, "/api/appearance", {
      method: "PUT",
      csrf,
      data: {
        themeMode: "light",
        uiTheme: "studio",
        headerConfig: {
          preset: "theme-auto",
          mobileViewMode: "auto",
          livePulseMode: "auto",
          widgets: {},
          customWidgetVisibility: {}
        }
      }
    });
    await page.goto(`/projects/${project.id}/sessions/${session.id}`);

    // Default "strip" header preset shows 1-tap horizontal view strip + live pulse on iOS!
    const viewStrip = page.getByRole("navigation", { name: "快捷工作区视图切换" });
    await expect(viewStrip).toBeVisible();
    await expect(page.getByRole("button", { name: /运行中心|个运行中任务/ })).toBeVisible();
    await maybeShot(page, "ios-header-strip-mode.png");

    // 1-tap switch straight to Git view
    await viewStrip.getByRole("button", { name: /^Git/ }).click();
    await expect(viewStrip.getByRole("button", { name: /^Git/ })).toHaveAttribute(
      "aria-current",
      "page"
    );

    // Open unified Appearance & Top-Bar Studio directly on the "自定义顶栏" tab!
    await page.getByRole("button", { name: "Session 更多操作" }).click();
    await page.getByRole("menuitem", { name: "自定义顶栏与组件" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("实时顶栏预览")).toBeVisible();
    await maybeShot(page, "ios-header-customizer.png");
    await dialog.locator('[data-header-preset="minimal"]').click();
    await dialog.getByRole("button", { name: "完成" }).click();

    // Minimal preset collapses mobile view bar back to compact dropdown!
    await expect(page.getByRole("navigation", { name: "快捷工作区视图切换" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "切换工作区视图" })).toBeVisible();

    // Verify ZERO horizontal overflow on iOS inside active session
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);

    await context.close();
    expect(errors).toEqual([]);
  });
});
