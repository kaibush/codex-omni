import { expect, test } from "@playwright/test";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";

test("agent workbench and composer route commands to one running child", async ({ page }) => {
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
  const taskInput = [
    "实现子代理模型选择器，检查桌面和手机布局。",
    ...Array.from({ length: 50 }, (_, index) => `要求 ${index + 1}：核对布局与交互细节。`),
    "最后请汇报完整验证结果。"
  ].join("\n");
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
              prompt: taskInput,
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
  const trigger = page.getByRole("button", { name: /^工作台与代理协作/ });
  await expect(trigger).toBeVisible();
  const drawer = page
    .getByRole("dialog")
    .or(page.getByRole("complementary", { name: "实时工作台", exact: true }));
  const openAgents = async () => {
    if ((page.viewportSize()?.width ?? 1280) < 640) {
      await page.getByRole("button", { name: "展开完整实时工作台", exact: true }).click();
    } else if ((await trigger.getAttribute("aria-pressed")) !== "true") {
      await trigger.click();
    }
    await drawer.getByRole("button", { name: "子代理", exact: true }).click();
  };
  await openAgents();
  await expect(drawer.getByText("还没有子代理")).toBeVisible();
  const preset = drawer.getByLabel("子代理模型");
  await preset.selectOption("gpt-5.5");
  await trigger.click();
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
  await openAgents();
  await expect(preset).toHaveValue("gpt-5.5");
  await expect(drawer.getByRole("button", { name: /^接口检查/ })).toBeVisible();
  await drawer.getByRole("button", { name: /前端开发/ }).click();
  await expect(drawer.getByRole("region", { name: "子代理任务输入" }).locator("p")).toHaveText(
    taskInput
  );
  const desktopScroller = drawer.locator(".subtle-scrollbar.overflow-y-auto").first();
  await expect(drawer.getByRole("button", { name: "滚动到底部", exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("agent-input-desktop.png") });
  const bounds = (await desktopScroller.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width - 3, bounds.y + 30);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width - 3, bounds.y + bounds.height * 0.7, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => desktopScroller.evaluate((node) => node.scrollTop)).toBeGreaterThan(200);
  await drawer.getByRole("button", { name: "返回代理列表" }).click();
  await trigger.click();
  await composer.fill("@");
  await expect(page.getByRole("option", { name: /代理 · 前端开发/ })).toBeVisible();
  await page.getByRole("option", { name: /代理 · 前端开发/ }).click();
  await composer.pressSequentially("first");
  await composer.press("Enter");
  await expect(page.getByText("代理忙")).toBeVisible();
  await expect(composer).toHaveValue(/first$/);
  await composer.press("Enter");
  await expect(composer).toHaveValue("");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await openAgents();
  await drawer.getByRole("button", { name: /前端开发/ }).click();
  await expect(drawer.getByText("运行模型 · gpt-5.5")).toBeVisible();
  const task = drawer.getByRole("region", { name: "子代理任务输入" });
  await expect(task.locator("p")).toHaveText(taskInput);
  await expect(task.getByRole("button", { name: "收起完整任务输入" })).toHaveAttribute(
    "aria-expanded",
    "true"
  );
  const scroller = drawer.locator(".subtle-scrollbar.overflow-y-auto").first();
  expect(await scroller.evaluate((node) => getComputedStyle(node).scrollbarWidth)).toBe("thin");
  await page.screenshot({ path: test.info().outputPath("agent-input-mobile.png") });
  await drawer.getByRole("button", { name: "滚动到底部", exact: true }).click();
  await expect
    .poll(() => scroller.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop))
    .toBeLessThan(5);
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
