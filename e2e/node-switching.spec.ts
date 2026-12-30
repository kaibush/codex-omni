import { expect, test } from "@playwright/test";
import { createChatSession, ensureWorkspace } from "./helpers";

test.beforeEach(async ({ page }) => {
  await ensureWorkspace(page);
  const nodes = [
    { id: "local", name: "本机", isLocal: true, online: true, enabled: true },
    { id: "remote", name: "US-CodexOmni", isLocal: false, online: true, enabled: true }
  ];
  await page.route("**/api/hub/status", (route) =>
    route.fulfill({ json: { hubEnabled: true, localNodeEnabled: true, mode: "hub" } })
  );
  await page.route("**/api/hub/nodes", (route) =>
    route.fulfill({ json: { nodes, localNodeEnabled: true } })
  );
});

test("switches settings from remote to local on the first selection and follows history", async ({
  page
}) => {
  await page.route("**/api/nodes/remote/api/**", async (route) => {
    const url = route.request().url().replace("/api/nodes/remote", "");
    if (!url.endsWith("/api/runtime")) return route.continue({ url });
    const response = await route.fetch({ url });
    const runtime = await response.json();
    runtime.host.hostname = "remote-host";
    await route.fulfill({ json: runtime });
  });
  await page.goto("/nodes/remote/settings/system-info");
  const target = page.getByRole("combobox").filter({ hasText: /^(本机|US-CodexOmni)\s*\(在线\)/ });
  await expect(target).toContainText("US-CodexOmni");
  await expect(page.getByText("remote-host", { exact: true })).toBeVisible();

  await target.click();
  await page.getByRole("option", { name: /本机/ }).click();
  await expect(page).toHaveURL("/settings/system-info");
  await expect(target).toContainText("本机");
  await expect(page.getByText("本地 SQLite")).toBeVisible();
  await expect(page.getByText("remote-host", { exact: true })).toHaveCount(0);

  await page.goBack();
  await expect(target).toContainText("US-CodexOmni");
  await expect(page.getByText("remote-host", { exact: true })).toBeVisible();
  await page.goForward();
  await expect(target).toContainText("本机");

  await target.click();
  await page.getByRole("option", { name: /US-CodexOmni/ }).click();
  await expect(page).toHaveURL("/nodes/remote/settings/system-info");
  await expect(target).toContainText("US-CodexOmni");
});

test("keeps one sidebar node switcher clear of new chat and collapse buttons", async ({ page }) => {
  const { project, session } = await createChatSession(page);
  await page.goto(`/projects/${project.id}/sessions/${session.id}`);
  const sidebar = page.locator(".workspace-sidebar");
  const switcher = sidebar.getByRole("button", { name: /切换客户端节点/ });
  await expect(switcher).toHaveCount(1);
  await sidebar.getByRole("button", { name: "新建对话", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "新建对话" })).toBeVisible();
  await page.keyboard.press("Escape");
  await sidebar.getByRole("button", { name: "折叠项目侧栏" }).click();
  await expect(switcher).toHaveCount(0);
  await sidebar.getByRole("button", { name: "展开项目侧栏" }).click();
  await expect(switcher).toBeVisible();
});
