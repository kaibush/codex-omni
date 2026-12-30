import { expect, test, type Page } from "@playwright/test";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";

function providerPicker(page: Page) {
  return page.getByRole("button", { name: "选择模型与供应商", exact: true });
}

async function fixture(page: Page) {
  await ensureWorkspace(page);
  const created = await createChatSession(page);
  const codex = { ...created.provider, name: `Codex ${created.session.id}` };
  await apiJson(page.request, `/api/providers/${created.provider.id}`, {
    method: "PUT",
    csrf: created.csrf,
    data: { name: codex.name, model: "fake-model", models: ["fake-model"] }
  });
  const claude = await apiJson<{ id: string; name: string }>(page.request, "/api/providers", {
    method: "POST",
    csrf: created.csrf,
    data: {
      name: `Claude ${created.session.id}`,
      kind: "claude-code",
      homeMode: "api-key",
      apiKey: "fixture-key",
      baseUrl: "http://127.0.0.1:1",
      model: "sonnet",
      models: ["sonnet", "opus"],
      isDefault: true
    }
  });
  const another = await apiJson<{ id: string; name: string }>(page.request, "/api/providers", {
    method: "POST",
    csrf: created.csrf,
    data: {
      name: `Claude Other ${created.session.id}`,
      kind: "claude-code",
      homeMode: "api-key",
      apiKey: "fixture-key-2",
      baseUrl: "http://127.0.0.1:1",
      model: "opus",
      models: ["opus"]
    }
  });
  const codexPeer = await apiJson<{ id: string; name: string }>(page.request, "/api/providers", {
    method: "POST",
    csrf: created.csrf,
    data: {
      name: `Codex Other ${created.session.id}`,
      kind: "codex",
      homeMode: "api-key",
      apiKey: "fixture-codex-key",
      baseUrl: "http://127.0.0.1:1/v1",
      model: "fixture-model",
      models: ["fixture-model"]
    }
  });
  await page.goto(`/projects/${created.project.id}/sessions/${created.session.id}`);
  await expect(providerPicker(page)).toBeVisible();
  return { ...created, codex, claude, another, codexPeer };
}

test("configures native providers against fixed client homes", async ({ page }) => {
  await fixture(page);
  await page
    .getByRole("button", { name: /^供应商(?:\s*\d+)?$/ })
    .first()
    .click();
  const providersDialog = page.getByRole("dialog", { name: "供应商管理", exact: true });
  const runtime = await apiJson<{ defaultCodexHome: string; defaultClaudeHome: string }>(
    page.request,
    "/api/runtime"
  );
  for (const kind of ["codex", "claude-code"] as const) {
    await providersDialog.getByRole("button", { name: "新增供应商", exact: true }).click();
    const form = page.getByRole("dialog", { name: "新增供应商", exact: true });
    await form.getByRole("combobox", { name: "客户端", exact: true }).selectOption(kind);
    if (kind === "claude-code") {
      await form.getByRole("button", { name: "运行设置 / 环境变量", exact: true }).click();
      await expect(form.getByLabel("config.toml", { exact: false })).toHaveCount(0);
      await expect(form.getByText("Claude 原生设置、Hooks 与 MCP", { exact: true })).toBeVisible();
    }
    await form.getByRole("button", { name: "客户端原生配置", exact: true }).click();
    await expect(form.getByLabel("API Key", { exact: false })).toBeDisabled();
    await expect(form.getByLabel("Base URL", { exact: true })).toBeDisabled();
    await expect(form.getByPlaceholder("/home/you/.codex")).toHaveCount(0);
    const name = `Native ${kind} ${Date.now()}`;
    await form.getByLabel("供应商名称", { exact: false }).fill(name);
    await form.getByRole("button", { name: "保存供应商", exact: true }).click();
    await expect(form).not.toBeVisible();
    const saved = await apiJson<Array<{ name: string; homeMode: string; runtimeHome: string }>>(
      page.request,
      "/api/providers"
    );
    expect(saved.find((provider) => provider.name === name)).toMatchObject({
      homeMode: "native",
      runtimeHome: kind === "codex" ? runtime.defaultCodexHome : runtime.defaultClaudeHome
    });
  }
});

for (const kind of ["codex", "claude-code"] as const) {
  test(`switches providers within one ${kind} conversation and offers a separate continuation`, async ({
    page
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const created = await fixture(page);
    const source =
      kind === "codex"
        ? created.session
        : await apiJson<{ id: string; providerId: string }>(
            page.request,
            `/api/projects/${created.project.id}/sessions`,
            {
              method: "POST",
              csrf: created.csrf,
              data: { clientType: kind, providerId: created.claude.id }
            }
          );
    const label = kind === "codex" ? "Codex" : "Claude Code";
    const target = kind === "codex" ? created.codexPeer : created.another;
    const foreign = kind === "codex" ? created.claude : created.codexPeer;
    await page.goto(`/projects/${created.project.id}/sessions/${source.id}`);
    const provider = providerPicker(page);
    const sheet = page.getByRole("dialog", { name: "模型与供应商", exact: true });
    const option = (name: string) => sheet.getByRole("button", { name, exact: true });
    await expect(provider).toHaveAttribute("title", new RegExp("^" + label + " · "));
    // A blank conversation may use the last composer preference. Explicitly
    // select A so that the later action really switches to another provider.
    const sourceName = kind === "codex" ? created.codex.name : created.claude.name;
    await provider.click();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText("客户端引擎")).toHaveCount(0);
    await option(sourceName).click();
    await sheet.getByRole("button", { name: "关闭抽屉" }).click();
    await expect(provider).toContainText(sourceName);
    await page.getByPlaceholder(new RegExp("询问 " + label)).fill("ORIGINAL_REQUEST");
    await page.getByRole("button", { name: "发送消息", exact: true }).click();
    await page.getByRole("button", { name: "使用该模型发送" }).click();
    await expect(page.getByText("已收到：ORIGINAL_REQUEST", { exact: true })).toBeVisible();
    await expect(provider).toBeEnabled();
    await provider.click();
    await expect(option(target.name)).toBeEnabled();
    await expect(option(foreign.name)).toHaveCount(0);
    await option(target.name).click();
    const dialog = page.getByRole("dialog", { name: "切换供应商", exact: true });
    await expect(dialog.getByRole("radio", { name: /在当前对话继续/ })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await dialog.getByRole("button", { name: "在当前对话继续", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page).toHaveURL(new RegExp("/sessions/" + source.id + "$"));
    await expect(provider).toHaveAttribute("title", new RegExp("^" + label + " · " + target.name));
    await page.getByPlaceholder(new RegExp("询问 " + label)).fill("CONTINUED_WITH_PROVIDER_B");
    await page.getByRole("button", { name: "发送消息", exact: true }).click();
    await expect(
      page.getByText("已收到：CONTINUED_WITH_PROVIDER_B", { exact: true })
    ).toBeVisible();
    await expect(provider).toBeEnabled();
    const detail = await apiJson<{
      session: { providerId: string; clientType: string };
      messages: Array<{ content: string }>;
    }>(page.request, `/api/sessions/${source.id}`);
    expect(detail.session).toMatchObject({ providerId: target.id, clientType: kind });
    expect(detail.messages.some((message) => message.content === "ORIGINAL_REQUEST")).toBe(true);
    expect(detail.messages.some((message) => message.content === "CONTINUED_WITH_PROVIDER_B")).toBe(
      true
    );
    // The API enforces the same client boundary as the provider sheet.
    const rejected = await page.request.put(`/api/sessions/${source.id}/provider`, {
      headers: { "x-csrf-token": created.csrf },
      data: { providerId: foreign.id }
    });
    expect(rejected.status()).toBe(400);
    await page.getByPlaceholder(new RegExp("询问 " + label)).fill("DRAFT_TO_KEEP");
    await provider.click();
    await option(sourceName).click();
    await dialog.getByRole("radio", { name: /新建分叉对话/ }).click();
    await dialog.getByRole("button", { name: "创建分叉对话", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page).not.toHaveURL(new RegExp("/sessions/" + source.id + "$"));
    await expect(provider).toHaveAttribute("title", new RegExp("^" + label + " · " + sourceName));
    await expect(page.getByPlaceholder(new RegExp("询问 " + label))).toHaveValue("DRAFT_TO_KEEP");
    const newId = new URL(page.url()).pathname.split("/").at(-1)!;
    const continued = await apiJson<{ session: { parentSessionId: string; clientType: string } }>(
      page.request,
      `/api/sessions/${newId}`
    );
    expect(continued.session).toMatchObject({ parentSessionId: source.id, clientType: kind });
    expect(errors).toEqual([]);
  });
}

test("creates a Claude conversation with its own providers and native runtime controls", async ({
  page
}) => {
  const created = await fixture(page);
  await page.getByPlaceholder(/询问 Codex/).fill("ONLY_CODEX_HISTORY");
  await page.getByRole("button", { name: "发送消息", exact: true }).click();
  await page.getByRole("button", { name: "使用该模型发送" }).click();
  await expect(page.getByText("已收到：ONLY_CODEX_HISTORY", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "新建对话", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "新建对话", exact: true });
  const sourceHistory = dialog.getByRole("button", { name: /ONLY_CODEX_HISTORY/ });
  await expect(sourceHistory).toBeVisible();
  await sourceHistory.click();
  await dialog.getByRole("button", { name: /Claude Code 原生计划/ }).click();
  await expect(sourceHistory).not.toBeVisible();
  await dialog.getByRole("button", { name: "开始全新对话" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(providerPicker(page)).toHaveAttribute(
    "title",
    new RegExp("^Claude Code · " + created.claude.name)
  );
  await expect(page.getByPlaceholder(/询问 Claude Code/)).toBeVisible();
  const createdId = new URL(page.url()).pathname.split("/").at(-1)!;
  const detail = await apiJson<{ session: { parentSessionId: string | null; clientType: string } }>(
    page.request,
    `/api/sessions/${createdId}`
  );
  expect(detail.session).toMatchObject({ parentSessionId: null, clientType: "claude-code" });
  await page.getByRole("button", { name: "运行权限与更多工具" }).click();
  const runtime = page.getByRole("dialog", { name: "运行权限与工具", exact: true });
  await expect(runtime.getByRole("combobox", { name: "工具权限", exact: true })).toBeVisible();
  const settings = await apiJson(page.request, "/api/settings");
  try {
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/settings") && response.request().method() === "PUT"
    );
    const plan = runtime.getByRole("button", { name: "计划", exact: true });
    await plan.click();
    expect((await saved).ok()).toBe(true);
    await expect(plan).toHaveAttribute("aria-pressed", "true");
    await page.screenshot({ path: "/tmp/codex-omni-claude-workspace.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(runtime).toBeVisible();
    const bounds = await runtime.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
    await page.screenshot({ path: "/tmp/codex-omni-claude-mobile.png", fullPage: true });
    await runtime.getByRole("button", { name: "关闭抽屉", exact: true }).click();
  } finally {
    await apiJson(page.request, "/api/settings", {
      method: "PUT",
      csrf: created.csrf,
      data: settings
    });
  }
});
