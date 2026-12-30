import { expect, test } from "@playwright/test";
import { createChatSession, ensureWorkspace } from "./helpers";

test("moves a task across columns and preserves its state after a failed change", async ({
  page
}) => {
  await ensureWorkspace(page);
  const { project, session } = await createChatSession(page);
  await page.goto(`/projects/${project.id}/sessions/${session.id}`);
  const board = page.getByRole("dialog", { name: "任务看板" });
  const open = async () => {
    await page.locator(".composer-shell textarea").waitFor();
    await page.keyboard.press("Control+k");
    await page.getByText("打开任务看板", { exact: true }).click();
    await expect(board).toBeVisible();
  };
  await open();
  await board.getByPlaceholder("添加任务…").fill("核对日夜配色");
  await board.getByRole("button", { name: "添加" }).click();
  const handle = board.getByTitle("拖到其他列更改状态");
  const doing = board.getByRole("region", { name: "进行中" });
  const status = board.getByRole("combobox", { name: "任务状态 · 核对日夜配色" });
  const drag = async () => {
    await handle.hover();
    await page.mouse.down();
    const rect = (await doing.boundingBox())!;
    await page.mouse.move(rect.x + 30, rect.y + 40, { steps: 10 });
  };
  await drag();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(status).toHaveValue("todo");
  await drag();
  await page.mouse.up();
  await expect(doing.getByText("核对日夜配色")).toBeVisible();
  await page.route(
    "**/api/tasks/*",
    (route) =>
      route.fulfill({
        status: 500,
        json: { error: "模拟提交失败" }
      }),
    { times: 1 }
  );
  await status.selectOption("blocked");
  await expect(page.getByText("模拟提交失败")).toBeVisible();
  await expect(status).toHaveValue("doing");
  await status.selectOption("done");
  await expect(status).toHaveValue("done");
  await page.reload();
  await open();
  await expect(status).toHaveValue("done");
  await expect(board.getByRole("button", { name: "打开对话" })).toBeVisible();
});
