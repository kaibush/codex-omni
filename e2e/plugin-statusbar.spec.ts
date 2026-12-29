import { expect, test as base } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";

const test = base.extend<{ node: { remote: string; csrf: string } }>({
  node: async ({ page }, use) => {
    const { startAgentMode } = await import("../apps/server/src/hub/agent-runner");
    await ensureWorkspace(page);
    const { csrfToken: csrf } = await apiJson<{ csrfToken: string }>(
      page.request,
      "/api/auth/session"
    );
    const { token } = await apiJson<{ token: string }>(page.request, "/api/hub/enrollment-tokens", {
      method: "POST",
      csrf,
      data: { nodeId: "agent-us", name: "US" }
    });
    const directory = await mkdtemp(join(tmpdir(), "omni-theme-agent-"));
    const agent = await startAgentMode({
      hubUrl: "http://127.0.0.1:" + (process.env.CODEX_OMNI_E2E_API_PORT ?? 8799),
      token,
      dataPath: join(directory, "test.db"),
      enableScheduledJobs: false,
      enableHostMetrics: false,
      enableDesktopAutoStart: false,
      enableUpdateCheck: false,
      logger: false
    });
    const remote = "/api/nodes/agent-us";
    try {
      await expect
        .poll(async () => (await page.request.get(remote + "/api/plugins")).ok())
        .toBe(true);
      await use({ remote, csrf });
    } finally {
      await agent.stop();
      await apiJson(page.request, "/api/hub/nodes/agent-us", { method: "DELETE", csrf });
      await rm(directory, { recursive: true, force: true });
    }
  }
});

test("uninstalling a US plugin clears its menu and status bar without removing the Hub copy", async ({
  page,
  node: { remote, csrf }
}) => {
  const { buildOmniPackage } = await import("../apps/server/src/plugin-host");
  const { project, session } = await createChatSession(page, remote);
  for (const [prefix, value] of [
    ["", "50%"],
    [remote, "78%"]
  ] as const) {
    const { archiveBuffer } = buildOmniPackage({
      manifest: {
        schemaVersion: 3,
        id: "test.tuner",
        name: "背景调光台",
        version: "1.0.0",
        kind: "ui-region",
        author: "test",
        description: "Same plugin on two independent nodes",
        permissions: ["ui:workbench", "ui:statusbar"],
        entrypoints: { client: "client.mjs" }
      },
      files: {
        "client.mjs": {
          encoding: "utf8",
          content: `export default { activate(ctx) {
        ctx.ui.registerMenu({ id: "tuner", menuId: "header/more", command: "tuner.open", label: "背景调光台" });
        ctx.ui.registerStatusbarItem({ id: "tuner", alignment: "right", component: () => "调光 ${value}" });
      } }`
        }
      }
    });
    await apiJson(page.request, prefix + "/api/plugins/install", {
      method: "POST",
      csrf,
      data: archiveBuffer
    });
  }

  await page.goto(`/nodes/agent-us/projects/${project.id}/sessions/${session.id}`);
  const footer = page.locator('[data-omni-region="shell.statusbar"]');
  await expect(footer).toHaveText("调光 78%");
  // Changes made outside this page should arrive through the selected node's socket.
  const toggle = (prefix: string, enabled: boolean) =>
    apiJson(page.request, prefix + "/api/plugins/test.tuner/state", {
      method: "PUT",
      csrf,
      data: { enabled }
    });
  await toggle(remote, false);
  await expect(footer).toHaveCount(0);
  await toggle(remote, true);
  await expect(footer).toHaveText("调光 78%");
  const menu = page.getByRole("button", { name: "Session 更多操作" });
  await menu.click();
  await expect(page.getByRole("menuitem", { name: "背景调光台" })).toBeVisible();
  await page.keyboard.press("Escape");

  const theme = page.getByRole("button", { name: "切换主题", exact: true });
  const popover = page.locator("[data-theme-popover-dock]");
  await theme.click();
  await popover.getByRole("button", { name: "插件" }).click();
  await expect(page.getByText("当前节点 · US", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^已安装 \(/ }).click();
  await page.getByRole("button", { name: "卸载 背景调光台" }).click();
  await expect(page.getByText("已卸载「背景调光台」")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(footer).toHaveCount(0);
  expect(await apiJson(page.request, remote + "/api/plugins")).toEqual({ plugins: [] });
  await menu.click();
  await expect(page.getByRole("menuitem", { name: "自定义顶栏与组件" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "背景调光台" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await toggle("", false);
  await toggle("", true);
  await theme.click();
  await popover.getByRole("button", { name: "布局" }).click();
  for (const mode of [
    "right-rail",
    "dock",
    "topbar",
    "zen-focus",
    "command-split",
    "left-rail",
    "theme-auto"
  ]) {
    const option = page.locator(`[data-layout-option="layoutMode:${mode}"]`);
    await option.click();
    await expect(option).toHaveAttribute("aria-pressed", "true");
    if (mode === "right-rail") {
      await expect
        .poll(async () => JSON.stringify(await apiJson(page.request, remote + "/api/appearance")))
        .toContain("right-rail");
      expect(JSON.stringify(await apiJson(page.request, "/api/appearance"))).not.toContain(
        "right-rail"
      );
    }
    if (mode === "command-split") await expect(page.getByLabel("底部指令状态栏")).toBeVisible();
    await expect(footer).toHaveCount(0);
  }

  await page.reload();
  await expect(menu).toBeVisible();
  await expect(footer).toHaveCount(0);
  await page.goto("/nodes/local");
  await expect(footer).toHaveText("调光 50%");
  await apiJson(page.request, "/api/plugins/test.tuner", { method: "DELETE", csrf });
  await expect(footer).toHaveCount(0);
});

test("uninstalling a Hub theme leaves the same theme on an independent node intact", async ({
  page,
  node: { remote, csrf }
}) => {
  const readAppearance = (prefix: string) =>
    apiJson<{ uiTheme: string }>(page.request, prefix + "/api/appearance");

  for (const [prefix, label, color] of [
    ["", "Hub theme", "red"],
    [remote, "US theme", "blue"]
  ] as const) {
    await apiJson(page.request, prefix + "/api/plugins/install", {
      method: "POST",
      csrf,
      data: {
        schemaVersion: 3,
        id: "test.colors",
        name: label,
        version: "1.0.0",
        kind: "theme",
        author: "test",
        description: "Independent node theme",
        permissions: ["ui:theme"],
        contributes: {
          themes: [
            {
              id: "test-colors",
              name: label,
              preview: {
                canvas: "#ffffff",
                surface: "#ffffff",
                sidebar: "#ffffff",
                accent: "#333333",
                accentSoft: "#aaaaaa",
                text: "#333333",
                border: "#555555"
              },
              tokens: { light: { "--card": color } }
            }
          ]
        }
      }
    });
  }
  await page.goto("/nodes/agent-us/settings/appearance");
  const card = page.locator('[data-theme-card="test-colors"]');
  const style = page.locator('style[data-omni-pkg-theme="test-colors"]');
  const target = page.getByRole("combobox").first();
  await expect(card).toContainText("US theme");
  expect(await style.textContent()).toContain("--card: blue");
  await card.click();
  await expect.poll(async () => (await readAppearance(remote)).uiTheme).toBe("test-colors");
  expect((await readAppearance("")).uiTheme).toBe("studio");

  await target.click();
  await page.getByRole("option", { name: /本机/ }).click();
  await expect(page).toHaveURL("/settings/appearance");
  await expect(card).toContainText("Hub theme");
  expect(await style.textContent()).toContain("--card: red");
  await expect(card).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "卸载主题插件 Hub theme" }).click();
  await expect(card).toHaveCount(0);
  await expect(style).toHaveCount(0);

  await target.click();
  await page.getByRole("option", { name: /US/ }).click();
  await expect(page).toHaveURL("/nodes/agent-us/settings/appearance");
  await expect(card).toContainText("US theme");
  await expect(card).toHaveAttribute("aria-pressed", "true");
  expect(await style.textContent()).toContain("--card: blue");
  await page.getByRole("button", { name: "卸载主题插件 US theme" }).click();
  await expect(style).toHaveCount(0);
  await expect.poll(async () => (await readAppearance(remote)).uiTheme).toBe("studio");
  await page.reload();
  await expect(page.locator('[data-theme-card="studio"]')).toHaveAttribute("aria-pressed", "true");
  await expect(card).toHaveCount(0);
});
