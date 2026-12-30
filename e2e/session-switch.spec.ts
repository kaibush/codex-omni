import { expect, test } from "@playwright/test";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";

test("keeps early edits to a saved draft while session details load", async ({ page }) => {
  await ensureWorkspace(page);
  const { session, project, provider } = await createChatSession(page);
  const draftKey = `codex-omni:draft:${project.id}:${session.id}`;
  await page.evaluate((key) => localStorage.setItem(key, "已保存"), draftKey);
  const detail = Promise.withResolvers<void>();
  await page.route(`**/api/sessions/${session.id}?*`, async (route) => {
    await detail.promise;
    await route.continue();
  });
  const skills: URLSearchParams[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/skills") skills.push(url.searchParams);
  });
  const composer = page.locator(".composer-shell textarea");
  const send = page.getByRole("button", { name: "发送消息", exact: true });
  try {
    await page.goto(`/projects/${project.id}/sessions/${session.id}`);
    await expect(composer).toHaveValue("已保存");
    await composer.press("End");
    await page.keyboard.insertText("，继续编辑");
    await expect(page.getByRole("button", { name: /Session 尚未加载完成/ })).toBeDisabled();
    expect(skills).toHaveLength(0);
  } finally {
    detail.resolve();
  }
  await expect(send).toBeEnabled();
  await expect(composer).toHaveValue("已保存，继续编辑");
  await expect.poll(() => skills.map((params) => params.get("providerId"))).toEqual([provider.id]);
});

test("switching to a fork on mobile keeps its origin out of the loading skeleton", async ({
  page
}) => {
  test.setTimeout(120_000);
  await ensureWorkspace(page);
  const { session, project, csrf } = await createChatSession(page);
  const fork = await apiJson<{ id: string; title: string }>(
    page.request,
    `/api/sessions/${session.id}/fork`,
    { method: "POST", csrf, data: {} }
  );
  await page.setViewportSize({ width: 402, height: 874 });
  await page.goto(`/projects/${project.id}/sessions/${session.id}`);
  await page.getByRole("button", { name: "打开项目侧栏" }).click();
  const row = page.locator(`.workspace-sidebar [data-project-id="${project.id}"]`);
  await expect(row).toBeVisible();
  const expand = row.getByRole("button", { name: `展开 ${project.name}`, exact: true });
  if (await expand.isVisible()) await expand.click();
  const target = row.getByTitle(fork.title, { exact: true });
  await expect(target).toBeVisible();

  const detail = Promise.withResolvers<void>();
  await page.route(`**/api/sessions/${fork.id}?*`, async (route) => {
    await detail.promise;
    await route.continue();
  });
  const loading = page.getByRole("status", { name: "正在加载对话" });
  const timeline = page.locator(".chat-scroll");
  try {
    await target.click();
    await expect(loading).toBeVisible();
    expect(await timeline.textContent()).toBe("");
  } finally {
    detail.resolve();
  }
  await expect(loading).toBeHidden();
  await expect(timeline).toContainText("这是分叉对话，原对话仍可查看。");
});
