import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";
import type { Message, SessionDetailPage } from "../apps/web/src/types";

async function outlineFixture(page: Page, mobile = false, emptyNewerPage = false) {
  await ensureWorkspace(page);
  const created = await createChatSession(page);
  const detail = await apiJson<SessionDetailPage>(
    page.request,
    `/api/sessions/${created.session.id}`
  );
  const messages: Message[] = Array.from({ length: 260 }, (_, index) => ({
    id: `outline-${String(index).padStart(3, "0")}`,
    sessionId: created.session.id,
    role: index % 10 === 0 ? "user" : "assistant",
    content: `Outline card ${String(index).padStart(3, "0")}`,
    providerId: created.provider.id,
    eventType: index % 10 === 0 ? "user.message" : "assistant.completed",
    itemId: index % 10 === 0 ? null : `outline-run:item-${index}`,
    dataJson: null,
    createdAt: 1000 + index,
    updatedAt: 1000 + index
  }));
  let newerRequests = 0;
  await page.route(`**/api/sessions/${created.session.id}/outline`, (route) =>
    route.fulfill({
      json: {
        items: messages
          .filter((message) => message.role === "user")
          .map((message) => ({
            id: message.id,
            title: message.content,
            createdAt: message.createdAt
          }))
      }
    })
  );
  await page.route(`**/api/sessions/${created.session.id}?*`, (route) => {
    const query = new URL(route.request().url()).searchParams;
    const around = query.get("aroundId");
    const after = query.get("afterId");
    const before = query.get("beforeId");
    let start: number;
    let end: number;
    if (around) {
      start = Math.max(0, messages.findIndex((message) => message.id === around) - 10);
      end = Math.min(messages.length, start + 50);
    } else if (after) {
      newerRequests += 1;
      start = messages.findIndex((message) => message.id === after) + 1;
      end = Math.min(messages.length, start + 50);
    } else {
      end = before ? messages.findIndex((message) => message.id === before) : messages.length;
      start = Math.max(0, end - 50);
    }
    const cursor = (index: number) => ({
      id: messages[index]!.id,
      createdAt: messages[index]!.createdAt
    });
    return route.fulfill({
      json: {
        ...detail,
        messages: messages
          .slice(start, end)
          .map((message) =>
            emptyNewerPage && after && newerRequests === 1
              ? { ...message, role: "run", eventType: "run.completed" }
              : message
          ),
        hasMore: start > 0,
        nextCursor: start > 0 ? cursor(start) : null,
        newerCursor: end < messages.length ? cursor(end - 1) : null
      }
    });
  });
  let connection: WebSocketRoute | undefined;
  let submitted = false;
  await page.routeWebSocket("**/api/ws", (ws) => {
    ws.onMessage((raw) => {
      const command = JSON.parse(String(raw));
      if (command.type === "session.subscribe") {
        connection = ws;
        ws.send(
          JSON.stringify({
            type: "session.snapshot",
            sessionId: created.session.id,
            payload: {
              session: detail.session,
              run: null,
              approvals: [],
              queue: [],
              replayTruncated: false,
              serverTime: Date.now()
            }
          })
        );
      }
      if (command.type === "turn.enqueue") submitted = true;
    });
  });
  if (mobile) await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/projects/${created.project.id}/sessions/${created.session.id}`);
  await expect(page.getByText("Outline card 259", { exact: true })).toBeVisible();
  const open = page.getByRole("button", { name: "打开对话大纲", exact: true });
  if (await open.isVisible()) await open.click();
  await page
    .getByRole("navigation", { name: "对话大纲" })
    .getByRole("button", { name: /Outline card 020/ })
    .click();
  await expect(page.locator('[data-message-id="outline-020"]')).toBeVisible();
  const close = page.getByRole("button", { name: "收起对话大纲", exact: true });
  if (await close.isVisible()) await close.click();
  return {
    created,
    newerRequests: () => newerRequests,
    submitted: () => submitted,
    send(type: string, payload: unknown) {
      connection!.send(
        JSON.stringify({ type, sessionId: created.session.id, requestId: "outline-live", payload })
      );
    }
  };
}

for (const mobile of [false, true]) {
  test(`scrolls forward from outline history through multiple pages on ${mobile ? "mobile" : "desktop"}`, async ({
    page
  }) => {
    const fixture = await outlineFixture(page, mobile);
    const scroller = page.locator(".chat-scroll");
    const before = await scroller.evaluate((node) => node.scrollTop);
    await scroller.evaluate((node) => {
      node.scrollTop += 300;
    });
    await page.evaluate(() => new Promise(requestAnimationFrame));
    expect(await scroller.evaluate((node) => node.scrollTop)).toBeGreaterThan(before + 200);
    for (let index = 0; index < 4; index += 1) {
      await scroller.evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
      await expect.poll(fixture.newerRequests).toBe(index + 1);
      await expect(page.getByText("正在加载后续对话", { exact: true })).toHaveCount(0);
    }
    await scroller.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
    });
    await expect(page.getByText("Outline card 259", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
}

test("continues paging automatically when the next page contains only hidden run records", async ({
  page
}) => {
  const fixture = await outlineFixture(page, false, true);
  await page.locator(".chat-scroll").evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await expect.poll(fixture.newerRequests).toBe(2);
  await expect(page.getByText("正在加载后续对话", { exact: true })).toHaveCount(0);
});

test("opens an unloaded historical message from a direct message link", async ({ page }) => {
  const fixture = await outlineFixture(page);
  await page.goto(
    `/projects/${fixture.created.project.id}/sessions/${fixture.created.session.id}#outline-100`
  );
  await expect(page.locator('[data-message-id="outline-100"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "返回最新", exact: true })).toBeVisible();
});

test("keeps the live viewport stable while thinking and tools stream after an outline jump and send", async ({
  page
}) => {
  const fixture = await outlineFixture(page);
  await page.locator(".composer-shell textarea").fill("继续处理最新任务");
  await page.getByRole("button", { name: "发送消息", exact: true }).click();
  const confirm = page.getByRole("button", { name: "使用该模型发送", exact: true });
  if (await confirm.isVisible()) await confirm.click();
  await expect.poll(fixture.submitted).toBe(true);
  fixture.send("turn.started", { startedAt: Date.now() });
  const scroller = page.locator(".chat-scroll");
  for (let index = 0; index < 8; index += 1) {
    fixture.send("reasoning.delta", {
      itemId: "thinking",
      text: `正在思考 ${index}`,
      phase: "in_progress"
    });
    fixture.send("tool.started", {
      itemId: `tool-${index}`,
      tool: "command",
      command: `检查 ${index}`,
      status: "in_progress"
    });
    fixture.send("tool.output", {
      itemId: `tool-${index}`,
      output: `完成 ${index}`,
      status: "completed"
    });
    await expect
      .poll(() =>
        scroller.evaluate((node) =>
          Math.abs(node.scrollHeight - node.clientHeight - node.scrollTop)
        )
      )
      .toBeLessThan(5);
    await expect(scroller.locator(".event-card.is-highlighted")).toHaveCount(0);
  }
});
