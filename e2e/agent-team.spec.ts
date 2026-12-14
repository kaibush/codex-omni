import { expect, test } from "@playwright/test";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";

test("agent drawer and composer route commands to one running child", async ({ page }) => {
  await ensureWorkspace(page, "queue");
  const { session, project, provider, csrf } = await createChatSession(page);
  await apiJson(page.request, `/api/providers/${provider.id}`, {
    method: "PUT",
    csrf,
    data: { name: "工作台演示", configToml: 'model = "gpt-5.5"\n', models: ["gpt-5.5"] }
  });
  const sent: string[] = [];
  page.on("websocket", (socket) =>
    socket.on("framesent", ({ payload }) => sent.push(String(payload)))
  );
  const target = { id: "agent-4321", runId: "run-5678" };
  const commands: unknown[] = [];
  let stopped = false;
  let fail = true;
  const startedAt = Date.now() - 65000;
  let launched = false;
  await page.route(`**/api/sessions/${session.id}/agents*`, (route) => {
    if (route.request().url().includes("?target="))
      return route.fulfill({
        json: [
          { id: "read", at: startedAt, title: "Read", text: "Workspace.tsx", status: "completed" },
          {
            id: "reply",
            at: startedAt + 24000,
            title: "代理回复",
            text: "已接入模型选择器，正在检查手机端的触控区域。",
            status: "completed"
          }
        ]
      });
    if (route.request().method() === "POST") {
      const command = route.request().postDataJSON();
      if (fail) {
        fail = false;
        return route.fulfill({ status: 409, json: { error: "代理忙" } });
      }
      commands.push(command);
      stopped = command.action === "stop";
      return route.fulfill({ json: { accepted: true } });
    }
    return route.fulfill({
      json: !launched
        ? []
        : [
            {
              ...target,
              name: "前端开发",
              model: "gpt-5.5",
              prompt: "实现子代理模型选择器，检查桌面和手机布局。",
              parentId: "",
              startedAt,
              updatedAt: startedAt,
              controllable: !stopped,
              status: stopped ? "stopped" : "running",
              logs: [
                {
                  id: "read",
                  at: startedAt,
                  title: "Read",
                  text: "Workspace.tsx",
                  status: "completed"
                }
              ]
            },
            {
              id: "review",
              runId: target.runId,
              name: "接口检查",
              model: "gpt-5.5",
              parentId: "",
              prompt: "核对队列恢复后的模型参数。",
              status: "completed",
              controllable: false,
              logs: [],
              startedAt: startedAt - 50000,
              updatedAt: startedAt - 13000
            }
          ]
    });
  });
  await page.goto(`/projects/${project.id}/sessions/${session.id}`);
  const trigger = page.getByRole("button", { name: /代理协作/ });
  await expect(trigger).toBeVisible();
  const drawer = page.getByRole("dialog");
  await trigger.click();
  await expect(drawer.getByText("还没有子代理")).toBeVisible();
  const preset = drawer.getByLabel("子代理模型");
  await preset.selectOption("gpt-5.5");
  await page.keyboard.press("Escape");
  const composer = page.locator(".composer-shell textarea");
  await composer.fill("请拆给两个子代理，分别实现模型选择器和检查接口。");
  await composer.press("Enter");
  await page.getByRole("button", { name: "使用该模型发送" }).click();
  await expect
    .poll(() => sent.some((frame) => frame.includes('"subagentModel":"gpt-5.5"')))
    .toBeTruthy();
  await expect(page.getByText(/已收到：请拆给/)).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        (key) => localStorage.getItem(key),
        `codex-omni:draft:${project.id}:${session.id}`
      )
    )
    .toBeNull();
  launched = true;
  await page.reload();
  await trigger.click();
  await expect(preset).toHaveValue("gpt-5.5");
  await expect(drawer.getByText("接口检查")).toBeVisible();
  await page.keyboard.press("Escape");
  await composer.fill("@");
  await expect(page.getByRole("button", { name: /代理 · 前端开发/ })).toBeVisible();
  await page.getByRole("button", { name: /代理 · 前端开发/ }).click();
  await composer.pressSequentially("first");
  await composer.press("Enter");
  await expect(page.getByText("代理忙")).toBeVisible();
  await expect(composer).toHaveValue(/first$/);
  await composer.press("Enter");
  await expect(composer).toHaveValue("");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await trigger.click();
  await drawer.getByRole("button", { name: /前端开发/ }).click();
  await expect(drawer.getByText("运行模型 · gpt-5.5")).toBeVisible();
  await drawer.getByText(/Read/).click();
  await expect(drawer.getByText("Workspace.tsx")).toBeVisible();
  await drawer.getByLabel("追加指令").fill("优先检查 390px 宽度下的布局");
  await drawer.getByRole("button", { name: "提交转发" }).click();
  await drawer.getByRole("button", { name: "停止任务" }).click();
  await drawer.getByRole("button", { name: "确认停止此代理" }).click();
  await expect(drawer.getByText(/已停止/)).toBeVisible();
  await expect(drawer.getByLabel("追加指令")).toHaveCount(0);
  expect(commands).toEqual([
    { ...target, action: "forward", message: "first" },
    { ...target, action: "forward", message: "优先检查 390px 宽度下的布局" },
    { ...target, action: "stop" }
  ]);
});
