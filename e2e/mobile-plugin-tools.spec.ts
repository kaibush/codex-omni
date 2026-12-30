import { expect, test, type Locator } from "@playwright/test";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";

test.use({ isMobile: true, hasTouch: true });

async function expectTouchTarget(button: Locator) {
  // The menu scales in on open. Measure the target once it reaches full size.
  await expect.poll(async () => {
    const box = await button.boundingBox();
    return box ? Math.min(box.width, box.height) : 0;
  }).toBeGreaterThanOrEqual(44);
}

test("opens plugin views and quick actions on phones and cleans up disabled plugins", async ({
  page
}) => {
  const { buildOmniPackage } = await import("../apps/server/src/plugin-host");
  await page.setViewportSize({ width: 1280, height: 844 });
  await ensureWorkspace(page);
  const { csrf, project, session } = await createChatSession(page);
  const installed = await apiJson<{ plugins: Array<{ id: string }> }>(page.request, "/api/plugins");
  for (const plugin of installed.plugins) {
    await apiJson(page.request, `/api/plugins/${plugin.id}`, { method: "DELETE", csrf });
  }
  const { archiveBuffer } = buildOmniPackage({
    manifest: {
      schemaVersion: 3,
      id: "test.mobile-tools",
      name: "手机插件",
      version: "1.0.0",
      kind: "workbench",
      author: "test",
      description: "Mobile workbench views and status actions",
      activationEvents: ["onStartup"],
      permissions: ["ui:workbench", "ui:statusbar"],
      entrypoints: { client: "client.mjs" }
    },
    files: {
      "client.mjs": {
        encoding: "utf8",
        content: `export default { activate(ctx) {
      const React = window.__OMNI_SHARED_RUNTIME__.React;
      ctx.ui.registerView({ id: "companion", container: "workbench.right", title: "伙伴面板",
        component: ({ projectId }) => React.createElement("div", null, "当前工程 " + projectId,
          React.createElement("button", { onClick: event => { event.currentTarget.textContent = "已互动"; } }, "互动伙伴")) });
      ctx.ui.registerStatusbarItem({ id: "focus", alignment: "right", component: () => React.createElement("button",
        { onClick: event => { event.currentTarget.textContent = "已暂停"; } }, "专注计时") });
    } }`
      }
    }
  });
  await apiJson(page.request, "/api/plugins/install", {
    method: "POST",
    csrf,
    data: archiveBuffer
  });
  await page.goto(`/projects/${project.id}/sessions/${session.id}`);
  await expect(page.locator('[data-omni-region="shell.statusbar"]')).toBeVisible();
  const more = page.getByRole("button", { name: "Session 更多操作" });
  const tools = page.getByRole("menuitem", { name: "插件面板与快捷操作" });
  await more.click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(tools).toHaveCount(0);
  await page.keyboard.press("Escape");
  for (const width of [320, 375, 402]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/projects/${project.id}/sessions/${session.id}`);
    await expect(page.getByRole("button", { name: "打开插件工具" })).toHaveCount(0);
    await expect(page.locator('[data-omni-region="shell.statusbar"]')).toBeHidden();
    await more.tap();
    await expectTouchTarget(tools);
    await tools.tap();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expectTouchTarget(sheet.getByRole("button", { name: "伙伴面板" }));
    await sheet.getByRole("button", { name: "伙伴面板" }).tap();
    await expect(sheet).toContainText("当前工程 " + project.id);
    const action = sheet.getByRole("button", { name: "互动伙伴" });
    await expect(action).toBeVisible();
    await action.tap();
    await expect(sheet.getByRole("button", { name: "已互动" })).toBeVisible();
    await sheet.getByRole("button", { name: "返回插件列表" }).tap();
    await expectTouchTarget(sheet.getByRole("button", { name: "专注计时" }));
    await sheet.getByRole("button", { name: "专注计时" }).tap();
    await expect(sheet.getByRole("button", { name: "已暂停" })).toBeVisible();
    await expectTouchTarget(sheet.getByRole("button", { name: "Close" }));
    const box = (await sheet.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    await sheet.getByRole("button", { name: "Close" }).tap();
  }
  // The plugin supplies no header commands. Home still needs a way to open its panel.
  await page.goto("/");
  const homeMore = page.getByRole("button", { name: "更多操作", exact: true });
  await homeMore.tap();
  await tools.tap();
  const dialog = page.getByRole("dialog", { name: "插件工具" });
  await expect(dialog).toBeVisible();
  await apiJson(page.request, "/api/plugins/test.mobile-tools/state", {
    method: "PUT",
    csrf,
    data: { enabled: false }
  });
  await expect(dialog).toHaveCount(0);
  await expect(homeMore).toHaveCount(0);
  await apiJson(page.request, "/api/plugins/test.mobile-tools", { method: "DELETE", csrf });
});

test("keeps project and session titles readable across mobile header presets", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 844 });
  await ensureWorkspace(page);
  const { csrf, project, session } = await createChatSession(page);
  await apiJson(page.request, `/api/sessions/${session.id}`, {
    method: "PUT",
    csrf,
    data: { title: "检查手机顶栏与插件交互的长会话标题" }
  });
  const appearance = (preset: string) =>
    apiJson(page.request, "/api/appearance", {
      method: "PUT",
      csrf,
      data: {
        appearanceScope: "global",
        headerConfig: {
          preset,
          mobileViewMode: "auto",
          livePulseMode: "always",
          widgets: { "terminal-processes": true, "recent-sessions": true },
          customWidgetVisibility: {}
        }
      }
    });
  for (const width of [320, 375, 402]) {
    await page.setViewportSize({ width, height: 844 });
    for (const preset of ["theme-auto", "strip", "adaptive", "minimal", "telemetry"]) {
      await appearance(preset);
      await page.goto(`/projects/${project.id}/sessions/${session.id}`);
      const title = page.locator(".workspace-header h1");
      await expect(title).toContainText("检查手机顶栏");
      const titleBox = (await title.boundingBox())!;
      expect(titleBox.width).toBeGreaterThan(120);
      const actions = page.locator(".workspace-header-actions");
      const actionBox = (await actions.boundingBox())!;
      expect(actionBox.y).toBeLessThanOrEqual(titleBox.y);
      expect(actionBox.y + actionBox.height).toBeGreaterThanOrEqual(titleBox.y + titleBox.height);
      const main = page.locator(".workspace-header-main");
      expect((await main.boundingBox())!.height).toBeLessThanOrEqual(56);
      await expectTouchTarget(page.getByRole("button", { name: "Session 更多操作" }));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width
      );
      const controls = await actions.locator("button:visible").all();
      for (const control of controls) {
        await control.scrollIntoViewIfNeeded();
        await expect(control).toBeInViewport({ ratio: 0.99 });
        await expectTouchTarget(control);
      }
      const iconWidths = await main.locator("button:visible svg:visible").evaluateAll((icons) =>
        icons.map((icon) => icon.getBoundingClientRect().width)
      );
      expect(Math.max(...iconWidths)).toBeLessThanOrEqual(14);
    }
  }
});

test("keeps crowded theme headers usable with multiple client nodes", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 844 });
  await ensureWorkspace(page);
  const { csrf, project, session } = await createChatSession(page);
  await apiJson(page.request, `/api/sessions/${session.id}`, {
    method: "PUT",
    csrf,
    data: { title: "检查不同主题下顶栏的长会话标题" }
  });
  // Install theme metadata so the existing theme CSS and layout defaults are exercised.
  await apiJson(page.request, "/api/plugins/install", {
    method: "POST",
    csrf,
    data: {
      schemaVersion: 3,
      id: "test.header-themes",
      name: "顶栏主题测试",
      version: "1.0.0",
      kind: "theme",
      author: "test",
      description: "Header layout fixtures",
      permissions: ["ui:theme"],
      contributes: {
        themes: [
          {
            id: "sakura",
            name: "Sakura",
            layoutMode: "left-rail",
            layoutConfig: { headerSurface: "floating-glass" }
          },
          { id: "ink-shan", name: "Ink", layoutMode: "zen-focus" },
          { id: "dock", name: "Dock", layoutMode: "dock" },
          { id: "matrix-core", name: "Matrix", layoutMode: "command-split" }
        ].map((theme) => ({
          ...theme,
          tokens: { light: {}, dark: {} },
          preview: {
            canvas: "#ffffff",
            surface: "#ffffff",
            sidebar: "#f1f2f4",
            accent: "#333333",
            accentSoft: "#eeeeee",
            text: "#333333",
            border: "#dddddd"
          }
        }))
      }
    }
  });
  await page.route("**/api/hub/status", (route) =>
    route.fulfill({ json: { hubEnabled: true, localNodeEnabled: true, mode: "hub" } })
  );
  await page.route("**/api/hub/nodes", (route) =>
    route.fulfill({
      json: {
        nodes: [
          { id: "local", name: "本机工作台长名称", isLocal: true, online: true, enabled: true },
          { id: "remote", name: "远程工作台", isLocal: false, online: true, enabled: true }
        ],
        localNodeEnabled: true
      }
    })
  );
  for (const [theme, mode, width] of [
    ["studio", "strip", 320],
    ["sakura", "dropdown", 375],
    ["ink-shan", "strip", 402],
    ["dock", "dropdown", 768],
    ["matrix-core", "strip", 1024],
    ["studio", "strip", 1680]
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await apiJson(page.request, "/api/appearance", {
      method: "PUT",
      csrf,
      data: {
        uiTheme: theme,
        themeMode: "light",
        appearanceScope: "global",
        headerConfig: {
          preset: "telemetry",
          mobileViewMode: mode,
          livePulseMode: "always",
          widgets: {},
          customWidgetVisibility: {}
        }
      }
    });
    await page.goto(`/projects/${project.id}/sessions/${session.id}`);
    await expect(page.locator("html")).toHaveAttribute("data-ui-theme", theme);
    const header = page.locator(".workspace-header");
    await expect(header.locator("h1")).toContainText("检查不同主题");
    if (width < 640) {
      const node = header.getByRole("button", { name: /切换客户端节点/ });
      await expectTouchTarget(node);
      expect(
        await node.evaluate((element) => {
          const parent = element.getBoundingClientRect();
          return Array.from(element.querySelectorAll("svg")).every((icon) => {
            const rect = icon.getBoundingClientRect();
            return rect.left >= parent.left && rect.right <= parent.right;
          });
        })
      ).toBe(true);
      expect((await header.locator("h1").boundingBox())!.width).toBeGreaterThan(76);
      const main = header.locator(".workspace-header-main");
      expect((await main.boundingBox())!.height).toBeLessThanOrEqual(56);
    }
    await page.evaluate(async () => {
      const loadModule = new Function("url", "return import(url)") as (
        url: string
      ) => Promise<typeof import("../apps/web/src/themes/header-config")>;
      const { registerHeaderWidget } = await loadModule("/src/themes/header-config.ts");
      const React = window.__OMNI_SHARED_RUNTIME__!.React;
      for (let index = 0; index < 8; index++) {
        registerHeaderWidget({
          id: `test.crowded-${index}`,
          label: `扩展 ${index}`,
          position: "right",
          render: () =>
            React.createElement(
              "button",
              {
                style: { minWidth: 80, minHeight: 32 },
                onClick: (event: { currentTarget: HTMLElement }) => {
                  event.currentTarget.textContent = "已打开扩展";
                }
              },
              `扩展 ${index}`
            )
        });
      }
    });
    const more = header.getByRole("button", { name: "Session 更多操作" });
    const before = (await more.boundingBox())!;
    const scroll = header.getByRole("group", { name: "顶栏快捷操作" });
    await expect(scroll.getByRole("button", { name: "扩展 7" })).toHaveCount(1);
    if (width < 640) {
      const recent = scroll.getByRole("button", { name: /最近对话/ });
      await expect(recent).toBeInViewport({ ratio: 0.99 });
      expect(await scroll.evaluate((element) => element.scrollLeft)).toBe(0);
      const start = (await scroll.boundingBox())!.x;
      if (mode === "dropdown") {
        const view = scroll.getByRole("button", { name: "切换工作区视图" });
        expect((await view.boundingBox())!.x).toBe(start);
        expect((await recent.boundingBox())!.x).toBe(start + 44);
        // A swipe cancels the pointer before the browser can synthesize a click.
        await view.dispatchEvent("pointerdown", { pointerType: "touch", button: 0 });
        await view.dispatchEvent("pointercancel", { pointerType: "touch" });
        await expect(view).toHaveAttribute("aria-expanded", "false");
        await view.tap();
        await page.getByRole("menuitem", { name: "对话", exact: true }).tap();
        await expect(view).toHaveAttribute("aria-expanded", "false");
      } else {
        expect((await recent.boundingBox())!.x).toBe(start);
      }
      const pulse = scroll.locator(".workspace-header-pulse");
      const terminal = scroll.getByRole("button", { name: "终端进程管理" });
      expect((await pulse.boundingBox())!.x).toBeGreaterThan((await recent.boundingBox())!.x);
      expect((await terminal.boundingBox())!.x).toBeGreaterThan((await pulse.boundingBox())!.x);
    }
    const regions = await header.evaluate((element) =>
      [
        ".workspace-header-context",
        ".workspace-header-views",
        ".workspace-header-actions"
      ].flatMap((selector) => {
        const item = element.querySelector(selector);
        if (!item || !item.getClientRects().length) return [];
        const rect = item.getBoundingClientRect();
        return [{ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }];
      })
    );
    for (let i = 0; i < regions.length; i++) {
      expect(regions[i].left).toBeGreaterThanOrEqual(0);
      expect(regions[i].right).toBeLessThanOrEqual(width);
      for (let j = i + 1; j < regions.length; j++) {
        const a = regions[i],
          b = regions[j];
        expect(
          a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
        ).toBe(true);
      }
    }
    await scroll.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
    await scroll.getByRole("button", { name: "扩展 7" }).click();
    await expect(scroll.getByRole("button", { name: "已打开扩展" })).toBeVisible();
    expect((await more.boundingBox())!.x).toBe(before.x);
    await more.click();
    await expect(page.getByRole("menuitem", { name: "重命名", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    if (width === 375 || width === 1680) {
      await page.screenshot({ path: `/tmp/codex-omni-header-${width}.png` });
    }
  }
  await apiJson(page.request, "/api/plugins/test.header-themes", { method: "DELETE", csrf });
});
