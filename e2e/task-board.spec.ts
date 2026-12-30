import { expect, test } from "@playwright/test";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";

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

test.describe("touch task board", () => {
  test.use({ hasTouch: true, isMobile: true });

  test("scrolls past a long column and drops the first task while the title has a draft", async ({
    page
  }) => {
    await ensureWorkspace(page);
    const { project, session, csrf } = await createChatSession(page);
    const tasksUrl = `/api/projects/${project.id}/tasks`;
    for (let i = 0; i < 14; i++) {
      await apiJson(page.request, tasksUrl, {
        method: "POST",
        csrf,
        data: { title: "待跟踪任务 " + i, status: "todo" }
      });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/projects/${project.id}/sessions/${session.id}`);
    await page.locator(".composer-shell textarea").waitFor();
    await page.keyboard.press("Control+k");
    await page.getByText("打开任务看板", { exact: true }).click();
    const board = page.getByRole("dialog", { name: "任务看板" });
    const card = board.getByRole("article").first();
    const title = await card.locator("p").innerText();
    const input = board.getByPlaceholder("添加任务…");
    await input.fill("未提交的草稿");
    const target = board.getByRole("region", { name: "进行中" });
    await expect(target).not.toBeInViewport();
    const handle = (await card.getByTitle("拖到其他列更改状态").boundingBox())!;
    const bounds = (await board.boundingBox())!;
    const touch = await page.context().newCDPSession(page);
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;
    const move = (top: number) =>
      touch.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: top }]
      });
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await move(y + 18);
    await expect(input).not.toBeFocused();
    await move(bounds.y + bounds.height - 12);
    await expect
      .poll(() => board.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop))
      .toBeLessThan(2);
    const drop = (await target.boundingBox())!;
    await move(drop.y + drop.height / 2);
    await expect(target).toBeInViewport();
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(target.getByText(title, { exact: true })).toBeVisible();
    await expect(input).toHaveValue("未提交的草稿");
  });
});
