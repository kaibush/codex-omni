import { expect, test } from "@playwright/test";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";
import type { Message, SessionDetailPage } from "../apps/web/src/types";

test("keeps a long command and its output in a single resizable scroll area", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 800 });
  await ensureWorkspace(page);
  const { project, provider, session } = await createChatSession(page);
  const detail = await apiJson<SessionDetailPage>(page.request, `/api/sessions/${session.id}`);
  const rows = Array.from({ length: 110 }, (_, i) => ` M apps/web/src/components/Panel${i}.tsx`);
  const command =
    "git diff --check && git -c core.quotepath=false status --short && " +
    "pnpm --filter @codex-omni/web test src/features/workspace/LiveWorkbench.test.tsx";
  const messages: Message[] = Array.from({ length: 15 }, (_, i) => {
    const data = {
      tool: "command",
      command: i === 14 ? command : `pnpm run check:workspace-${i}`,
      output: i === 14 ? rows.join("\n") : "OK",
      status: "completed",
      phase: "completed"
    };
    return {
      id: "work-" + i,
      sessionId: session.id,
      providerId: provider.id,
      role: i ? "tool" : "user",
      itemId: i ? "work:tool-" + i : null,
      eventType: i ? "tool.output" : "user.message",
      content: i ? data.output : "检查工作区改动",
      dataJson: i ? JSON.stringify(data) : null,
      createdAt: 1000 + i,
      updatedAt: 1000 + i
    };
  });
  const history = Array.from({ length: 12 }, (_, index) => ({
    ...messages[0]!,
    id: "question-" + index,
    content: "检查第 " + (index + 1) + " 组测试的运行结果",
    createdAt: 800 + index,
    updatedAt: 800 + index
  }));
  messages.unshift(...history);
  await page.route(`**/api/sessions/${session.id}?*`, (route) =>
    route.fulfill({ json: { ...detail, messages, hasMore: false, nextCursor: null } })
  );
  await page.goto(`/projects/${project.id}/sessions/${session.id}`);
  const log = page.getByRole("region", { name: "命令与输出" });
  await expect(log).toBeVisible();
  const expand = log.getByRole("button", { name: "展开完整命令" });
  await expect(expand).toBeVisible();
  const outer = page.locator(".subtle-scrollbar").filter({ has: log });
  await expect(outer).toHaveCount(1);
  expect(await outer.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await log.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  const chat = page.locator(".chat-scroll");
  const indicators = page.locator("[data-omni-scrollbar]");
  const thumbColor = (element: Element) =>
    getComputedStyle(element, "::-webkit-scrollbar-thumb").backgroundColor;
  const transparent = "rgba(0, 0, 0, 0)";
  await page.mouse.move(1040, 20);
  await expect(indicators).toHaveCount(0);
  expect(await log.evaluate(thumbColor)).toBe(transparent);
  expect(await outer.evaluate(thumbColor)).toBe(transparent);
  expect(await chat.evaluate(thumbColor)).toBe(transparent);

  await chat.hover();
  await expect(chat).toHaveAttribute("data-omni-scrollbar", "ready");
  expect(await chat.evaluate(thumbColor)).not.toBe(transparent);
  await outer.hover({ position: { x: 8, y: 8 } });
  await expect(outer).toHaveAttribute("data-omni-scrollbar", "ready");
  await expect(indicators).toHaveCount(1);
  await log.hover();
  await expect(log).toHaveAttribute("data-omni-scrollbar", "ready");
  await expect(indicators).toHaveCount(1);
  expect(await log.evaluate(thumbColor)).not.toBe(transparent);
  expect(await outer.evaluate(thumbColor)).toBe(transparent);
  expect(await chat.evaluate(thumbColor)).toBe(transparent);
  const smallHeight = await log.evaluate((el) => el.clientHeight);
  await expand.click();
  await expect(log.getByRole("button", { name: "收起命令" })).toBeVisible();
  expect(
    await log.evaluate(
      (el) =>
        Array.from(el.querySelectorAll("*")).filter(
          (node) =>
            node.scrollHeight > node.clientHeight &&
            ["auto", "scroll"].includes(getComputedStyle(node).overflowY)
        ).length
    )
  ).toBe(0);
  await page.setViewportSize({ width: 1500, height: 965 });
  await expect.poll(() => log.evaluate((el) => el.clientHeight)).toBeGreaterThan(smallHeight);
  await log.focus();
  await chat.hover();
  await expect(chat).toHaveAttribute("data-omni-scrollbar", "ready");
  await page.keyboard.press("PageDown");
  await expect.poll(() => log.evaluate((el) => el.scrollTop)).toBeGreaterThan(50);
  await expect(log).toHaveAttribute("data-omni-scrollbar", "scrolling");
  await expect(indicators).toHaveCount(1);

  await page.keyboard.press("End");
  await expect
    .poll(() => log.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight))
    .toBeLessThan(2);
  await log.hover();
  const before = await outer.evaluate((el) => el.scrollTop);
  await page.mouse.wheel(0, 270);
  await expect.poll(() => outer.evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
  await expect(outer).toHaveAttribute("data-omni-scrollbar", "scrolling");
  await expect(indicators).toHaveCount(1);
  await outer.evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.keyboard.press("Home");
  await expect.poll(() => log.evaluate((el) => el.scrollTop)).toBe(0);
  const box = (await log.boundingBox())!;
  await page.mouse.move(box.x + box.width - 6, box.y + 18);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 6, box.y + box.height * 0.75, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => log.evaluate((el) => el.scrollTop)).toBeGreaterThan(500);

  await page.getByRole("button", { name: "过滤日志" }).click();
  await page.getByPlaceholder("过滤输出关键词…").fill("Panel93.tsx");
  await expect(log.locator("pre")).toHaveText("M apps/web/src/components/Panel93.tsx");
  expect(await log.evaluate((el) => el.scrollHeight === el.clientHeight)).toBe(true);
  await log.hover();
  await expect(indicators).toHaveCount(0);
  await page.setViewportSize({ width: 1500, height: 620 });
  await expect.poll(() => outer.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await page.mouse.move(1040, 20);
  await log.hover();
  await expect(outer).toHaveAttribute("data-omni-scrollbar", "ready");
  await expect(indicators).toHaveCount(1);
});
