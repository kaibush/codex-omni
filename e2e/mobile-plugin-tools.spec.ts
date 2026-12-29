import { expect, test, type Locator } from "@playwright/test";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";

test.use({ isMobile: true, hasTouch: true });

async function expectTouchTarget(button: Locator) {
  const box = (await button.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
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
  await expect(page.getByRole("button", { name: "打开插件工具" })).toBeHidden();
  for (const width of [320, 375, 402]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/projects/${project.id}/sessions/${session.id}`);
    const launcher = page.getByRole("button", { name: "打开插件工具" });
    await expectTouchTarget(launcher);
    await expect(page.locator('[data-omni-region="shell.statusbar"]')).toBeHidden();
    await launcher.tap();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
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
  await apiJson(page.request, "/api/plugins/test.mobile-tools/state", {
    method: "PUT",
    csrf,
    data: { enabled: false }
  });
  await expect(page.getByRole("button", { name: "打开插件工具" })).toHaveCount(0);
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
    for (const preset of ["strip", "adaptive", "minimal", "telemetry"]) {
      await appearance(preset);
      await page.goto(`/projects/${project.id}/sessions/${session.id}`);
      const title = page.locator(".workspace-header h1");
      await expect(title).toContainText("检查手机顶栏");
      const titleBox = (await title.boundingBox())!;
      expect(titleBox.width).toBeGreaterThan(160);
      const actions = page.locator(".workspace-header-actions");
      const actionBox = (await actions.boundingBox())!;
      expect(actionBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height);
      await expectTouchTarget(page.getByRole("button", { name: "Session 更多操作" }));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width
      );
      const controls = await actions.locator("button:visible").all();
      for (const control of controls) {
        const box = (await control.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    }
  }
});
