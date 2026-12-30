import { expect, test } from "@playwright/test";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";

test.use({ isMobile: true, hasTouch: true });

test("controls both bottom bars, preserves plugin access, and persists the display choice", async ({ page }) => {
  const { buildOmniPackage } = await import("../apps/server/src/plugin-host");
  await page.setViewportSize({ width: 1280, height: 844 });
  await ensureWorkspace(page);
  const { csrf, project, session } = await createChatSession(page);
  const { archiveBuffer } = buildOmniPackage({
    manifest: {
      schemaVersion: 3,
      id: "test.statusbar-visibility",
      name: "状态栏测试",
      version: "1.0.0",
      kind: "workbench",
      author: "test",
      description: "Statusbar visibility and region integration",
      activationEvents: ["onStartup"],
      permissions: ["ui:workbench", "ui:statusbar", "ui:regions:wrap"],
      entrypoints: { client: "client.mjs" }
    },
    files: {
      "client.mjs": {
        encoding: "utf8",
        content: `export default { activate(ctx) {
          const React = window.__OMNI_SHARED_RUNTIME__.React;
          ctx.ui.registerStatusbarItem({ id: "status", alignment: "right",
            component: () => React.createElement("button", null, "状态栏快捷操作") });
          ctx.ui.registerView({ id: "panel", container: "workbench.right", title: "独立插件面板",
            component: () => React.createElement("p", null, "插件仍在运行") });
          ctx.ui.wrapRegion("shell.statusbar", Inner => props =>
            React.createElement("section", { "data-testid": "statusbar-wrapper" },
              React.createElement(Inner, props)));
        } }`
      }
    }
  });
  await apiJson(page.request, "/api/plugins/install", { method: "POST", csrf, data: archiveBuffer });
  await apiJson(page.request, "/api/appearance", {
    method: "PUT", csrf,
    data: { appearanceScope: "global", layoutConfig: { layoutMode: "command-split", statusbarMode: "auto" } }
  });
  const workspace = `/projects/${project.id}/sessions/${session.id}`;
  await page.goto(workspace);
  const commandBar = page.locator('footer[aria-label="底部指令状态栏"]');
  const pluginBar = page.locator('footer[aria-label="插件状态栏"]');
  const wrapper = page.getByTestId("statusbar-wrapper");
  await expect(commandBar).toBeVisible();
  await expect(pluginBar).toBeVisible();
  await expect(wrapper.locator("footer")).toHaveCount(2);

  const more = page.getByRole("button", { name: "Session 更多操作" });
  const tools = page.getByRole("menuitem", { name: "插件面板与快捷操作" });
  for (const width of [375, 700, 767]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(commandBar).toBeHidden();
    await expect(pluginBar).toBeHidden();
    if (width === 375) await page.getByRole("button", { name: "折叠项目侧栏" }).click();
    await more.click();
    await tools.click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "独立插件面板" }).click();
    await expect(sheet).toContainText("插件仍在运行");
    await sheet.getByRole("button", { name: "Close" }).click();
  }
  const setMode = async (mode: "auto" | "show" | "hide") => {
    await page.goto("/settings/appearance");
    const choice = page.locator(`[data-layout-option="statusbarMode:${mode}"]`);
    await choice.click();
    await expect(choice).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => {
      const appearance = await apiJson<{ layoutConfig: { statusbarMode?: string } }>(page.request, "/api/appearance");
      return appearance.layoutConfig.statusbarMode;
    }).toBe(mode);
    await page.goto(workspace);
  };
  await page.setViewportSize({ width: 375, height: 844 });
  await setMode("show");
  await expect(commandBar).toBeVisible();
  await expect(pluginBar).toBeVisible();
  const target = await pluginBar.getByRole("button", { name: "状态栏快捷操作" }).boundingBox();
  expect(target!.width).toBeGreaterThanOrEqual(44);
  expect(target!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await setMode("hide");
  await expect(wrapper).toHaveCount(0);
  await more.click();
  await tools.click();
  await expect(page.getByRole("dialog", { name: "插件工具" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(page.getByRole("dialog", { name: "插件工具" })).toHaveCount(0);
  await expect(commandBar).toHaveCount(0);
  await expect(pluginBar).toHaveCount(0);
  await setMode("auto");
  await expect(commandBar).toBeVisible();
  await expect(pluginBar).toBeVisible();
  await page.setViewportSize({ width: 767, height: 844 });
  await expect(commandBar).toBeHidden();
  await page.setViewportSize({ width: 768, height: 844 });
  await expect(commandBar).toBeVisible();
  await more.click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(tools).toHaveCount(0);
  await page.keyboard.press("Escape");
  await apiJson(page.request, "/api/plugins/test.statusbar-visibility", { method: "DELETE", csrf });
  await expect(pluginBar).toHaveCount(0);
});
