import { expect, test } from "@playwright/test";
import { createChatSession, ensureWorkspace } from "./helpers";

test("agent drawer and composer route commands to one running child", async ({ page }) => {
  await ensureWorkspace(page, "queue");
  const { session, project } = await createChatSession(page);
  const target = { id: "agent-4321", runId: "run-5678" };
  const commands: unknown[] = [];
  let stopped = false;
  let fail = true;
  const startedAt = Date.now();
  await page.route(`**/api/sessions/${session.id}/agents*`, (route) => {
    if (route.request().url().includes("?target="))
      return route.fulfill({
        json: [
          { id: "read", at: startedAt, title: "Read", text: "Workspace.tsx", status: "completed" }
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
      json: [
        {
          ...target,
          name: "前端开发",
          prompt: "实现页面",
          parentId: "",
          startedAt,
          updatedAt: startedAt,
          controllable: !stopped,
          status: stopped ? "stopped" : "running",
          logs: [
            { id: "read", at: startedAt, title: "Read", text: "Workspace.tsx", status: "completed" }
          ]
        }
      ]
    });
  });
  await page.goto(`/projects/${project.id}/sessions/${session.id}`);
  const trigger = page.getByRole("button", { name: /代理协作/ });
  await expect(trigger).toBeVisible();
  const composer = page.locator(".composer-shell textarea");
  await composer.fill("@");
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
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("button", { name: /前端开发/ }).click();
  await drawer.getByText(/Read/).click();
  await expect(drawer.getByText("Workspace.tsx")).toBeVisible();
  await drawer.getByLabel("追加指令").fill("second");
  await drawer.getByRole("button", { name: "提交转发" }).click();
  await drawer.getByRole("button", { name: "停止任务" }).click();
  await drawer.getByRole("button", { name: "确认停止此代理" }).click();
  await expect(drawer.getByText(/已停止/)).toBeVisible();
  await expect(drawer.getByLabel("追加指令")).toHaveCount(0);
  expect(commands).toEqual([
    { ...target, action: "forward", message: "first" },
    { ...target, action: "forward", message: "second" },
    { ...target, action: "stop" }
  ]);
});
