import { expect, test } from "@playwright/test";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";
import type { SessionDetailPage } from "../apps/web/src/types";

test("opens local controls and resolves a project skill shortcut before the first turn", async ({ page }) => {
  await ensureWorkspace(page);
  const { project, session, directory } = await createChatSession(page);
  const skill = path.join(directory, ".agents", "skills", "impeccable");
  const nested = path.join(skill, "subskills", "workspace");
  await mkdir(nested, { recursive: true });
  await writeFile(path.join(nested, "SKILL.md"), "---\nname: style-workspace\ndescription: Workspace design\n---\n");
  await writeFile(path.join(skill, "SKILL.md"), [
    "---", "name: impeccable", "description: Improve UI", "---", "## Commands", "",
    "| Command | Playbook |", "|---|---|", "| `audit` | Review accessibility |"
  ].join("\n"));
  await page.goto(`/projects/${project.id}/sessions/${session.id}`);
  const composer = page.getByPlaceholder(/询问 Codex/);
  await composer.fill("/");
  await expect(page.getByRole("option", { name: /\/compact/ })).toBeVisible();
  await expect(page.getByRole("option", { name: /\/goal\b/ })).toBeVisible();
  await expect(page.getByRole("option", { name: /\/audit/ })).toBeVisible();
  await expect(page.getByRole("option", { name: /\/terminal\b/ })).toBeVisible();
  await composer.fill("/goal");
  await composer.press("Enter");
  await expect(page.getByText("当前对话还没有目标")).toBeVisible();
  await expect(composer).toHaveValue("");
  await composer.fill("/goal --budget 0 无效目标");
  await composer.press("Enter");
  await expect(page.getByText(/请填写正整数 token 预算/)).toBeVisible();
  await composer.fill("/keymap");
  await page.getByRole("button", { name: "发送消息", exact: true }).click();
  await expect(page.getByText("/keymap 暂未接入工作台")).toBeVisible();
  await expect(composer).toHaveValue("/keymap");
  await composer.fill("/remote");
  await expect(page.getByRole("option", { name: /\/remote\b.*终端专用/ })).toBeVisible();
  await composer.fill("/style-w");
  await composer.press("Tab");
  await expect(composer).toHaveValue("/style-workspace ");
  await composer.fill("/model");
  await composer.press("Enter");
  await expect(page.getByRole("dialog", { name: "模型与供应商" })).toBeVisible();
  await expect(composer).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "模型与供应商" })).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "关闭项目侧栏" }).press("Enter");
  await composer.fill("/au");
  await composer.press("Tab");
  await expect(composer).toHaveValue("/audit ");
  await composer.pressSequentially("header");
  await page.getByRole("button", { name: "发送消息", exact: true }).click();
  await page.getByRole("button", { name: "使用该模型发送" }).click();
  await expect(page.getByText("已收到：$impeccable audit header")).toBeVisible();
  const detail = await apiJson<SessionDetailPage>(page.request, `/api/sessions/${session.id}`);
  expect(detail.messages.filter((item) => item.role === "user").map((item) => item.content))
    .toEqual(["$impeccable audit header"]);
});

test("discovers Claude project commands and refreshes them before the first message", async ({ page }) => {
  await ensureWorkspace(page);
  const { csrf, project, directory } = await createChatSession(page);
  const provider = await apiJson<{ id: string }>(page.request, "/api/providers", {
    method: "POST", csrf,
    data: {
      kind: "claude-code", name: "Claude test", homeMode: "api-key", model: "sonnet",
      apiKey: "fixture", baseUrl: "http://127.0.0.1:1"
    }
  });
  const session = await apiJson<{ id: string }>(page.request, `/api/projects/${project.id}/sessions`, {
    method: "POST", csrf, data: { providerId: provider.id, clientType: "claude-code" }
  });
  const commands = path.join(directory, ".claude", "commands", "team");
  await mkdir(commands, { recursive: true });
  await writeFile(path.join(commands, "ship.md"), "---\ndescription: Ship code\n---\nShip $ARGUMENTS");
  await page.goto(`/projects/${project.id}/sessions/${session.id}`);
  const composer = page.getByPlaceholder(/询问 Claude/);
  await composer.fill("/");
  await expect(page.getByRole("option", { name: /\/team:ship/ })).toBeVisible();
  await expect(page.getByRole("option", { name: /\/usage\b/ })).toBeVisible();
  await expect(page.getByRole("option", { name: /\/goal\b/ })).toBeVisible();
  await composer.fill("/cost");
  await expect(page.getByRole("option", { name: /\/cost\b.*Claude 原生/ })).toBeVisible();
  await composer.fill("/focus");
  await expect(page.getByRole("option", { name: /\/focus\b.*Web 未适配/ })).toBeVisible();
  await page.getByRole("button", { name: "发送消息", exact: true }).click();
  await expect(page.getByText("/focus 暂未接入工作台")).toBeVisible();
  await expect(page.getByRole("button", { name: "复制并打开终端" })).toBeVisible();
  const detail = await apiJson<SessionDetailPage>(page.request, "/api/sessions/" + session.id);
  expect(detail.messages.filter((message) => message.role === "user")).toEqual([]);
  await unlink(path.join(commands, "ship.md"));
  await writeFile(path.join(commands, "publish.md"), "---\ndescription: Publish code\n---\nPublish $ARGUMENTS");
  await composer.fill("/reload-skills");
  await composer.press("Enter");
  await expect(composer).toHaveValue("");
  await composer.fill("/team:");
  await expect(page.getByRole("option", { name: /\/team:publish/ })).toBeVisible();
  await expect(page.getByRole("option", { name: /\/team:ship/ })).toHaveCount(0);
  await composer.press("Tab");
  await expect(composer).toHaveValue("/team:publish ");
});

test("sends a message, streams the fake reply, and keeps it after reload", async ({ page }) => {
  await ensureWorkspace(page);
  const created = await createChatSession(page);
  await page.goto(`/projects/${created.project.id}/sessions/${created.session.id}`);
  const composer = page.getByPlaceholder(/询问 Codex/);
  await expect(composer).toBeVisible();
  await composer.fill("hello stream");
  const send = page.getByRole("button", { name: "发送消息" });
  await expect(send).toBeEnabled();
  await send.click();
  await page.getByRole("button", { name: "使用该模型发送" }).click();
  await expect(page.getByText("已收到：hello stream")).toBeVisible();
  await page.reload();
  await expect(page.getByText("已收到：hello stream")).toBeVisible();
});

test("stops the displayed run and ignores a delayed stop after sending again", async ({ page }) => {
  await ensureWorkspace(page);
  const { project, session, csrf } = await createChatSession(page);
  await page.goto(`/projects/${project.id}/sessions/${session.id}`);
  const composer = page.getByPlaceholder(/询问 Codex/);
  const send = page.getByRole("button", { name: "发送消息", exact: true });
  const stop = page.getByRole("button", { name: "停止当前任务", exact: true });
  const url = `/api/runs/${session.id}/cancel`;
  await composer.fill("first ".repeat(1000));
  await send.click();
  await page.getByRole("button", { name: "使用该模型发送" }).click();
  const response = page.waitForResponse((res) => res.url().endsWith(url));
  await stop.click();
  const cancelled = await response;
  expect(await cancelled.json()).toEqual({ ok: true });
  const data = cancelled.request().postDataJSON();
  expect(data.runId).toBeTruthy();
  await expect(stop).toBeHidden();
  await page.reload();
  await composer.fill("second ".repeat(1000));
  await send.click();
  await expect(stop).toBeVisible();
  expect(await apiJson(page.request, url, { method: "POST", csrf, data })).toEqual({ ok: false });
  await stop.click();
  await expect(stop).toBeHidden();
  const detail = await apiJson<SessionDetailPage>(page.request, `/api/sessions/${session.id}`);
  expect(detail.session.status).toBe("cancelled");
  expect(detail.messages.some((item) => item.eventType === "run.failed")).toBe(false);
});

test("starts queue mode while idle and automatically sends waiting messages after reload", async ({
  page
}) => {
  await ensureWorkspace(page, "queue");
  const created = await createChatSession(page);
  await page.goto(`/projects/${created.project.id}/sessions/${created.session.id}`);
  const composer = page.getByPlaceholder(/询问 Codex/);
  const first = `queued first ${"streaming ".repeat(1000).trim()}`;
  await composer.fill(first);
  await page.getByRole("button", { name: "加入消息队列", exact: true }).click();
  await page.getByRole("button", { name: "使用该模型发送" }).click();
  await expect(page.getByRole("button", { name: "停止当前任务", exact: true })).toBeVisible();
  const queue = page.getByRole("region", { name: "待发送消息队列" });
  await composer.fill("queued second");
  await page.getByRole("button", { name: "加入消息队列", exact: true }).click();
  await expect(queue.getByText("queued second", { exact: true })).toBeVisible();
  const insert = queue.getByRole("button", { name: "直接插入队列消息", exact: true });
  await expect(insert).toHaveText("");
  await expect(insert).toHaveAttribute("title", "立即插队发送");
  await expect(insert.locator("svg")).toHaveClass(/lucide-zap/);
  await expect(queue.getByText("待发", { exact: true })).toBeVisible();
  await composer.fill("queued third");
  await page.getByRole("button", { name: "加入消息队列", exact: true }).click();
  await expect(queue.getByRole("button", { name: "直接插入队列消息", exact: true })).toHaveCount(2);
  await expect(queue.getByText("当前任务结束后依次发送", { exact: true })).toBeVisible();
  await page.reload();
  await expect(queue.getByRole("button", { name: "直接插入队列消息", exact: true })).toHaveCount(2);
  await expect(page.getByText("已收到：queued second", { exact: true })).toBeVisible({
    timeout: 30_000
  });
  await expect(page.getByText("已收到：queued third", { exact: true })).toBeVisible();
  await expect(queue).toHaveCount(0);
  const detail = await apiJson<SessionDetailPage>(
    page.request,
    `/api/sessions/${created.session.id}`
  );
  expect(
    detail.messages.filter((message) => message.role === "user").map((message) => message.content)
  ).toEqual([first, "queued second", "queued third"]);
  await page.reload();
  await expect(page.getByText("已收到：queued second", { exact: true })).toBeVisible();
  await expect(page.getByText("已收到：queued third", { exact: true })).toBeVisible();
  await expect(queue).toHaveCount(0);
});
