import { expect, test } from "@playwright/test";
import { ensureWorkspace } from "./helpers";

test.use({ hasTouch: true, isMobile: true });

test("the mobile hub scrolls through all nodes while the header stays in view", async ({
  page,
  browserName
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await ensureWorkspace(page);
  const nodes = ["本机", "US", "JP"].map((name, index) => ({
    id: index ? name.toLowerCase() : "local",
    name,
    isLocal: index === 0,
    online: true,
    enabled: true,
    tags: [],
    capabilities: { codex: true, claude: true, desktop: true, serverPlugins: true }
  }));
  await page.route("**/api/hub/status", (route) =>
    route.fulfill({ json: { hubEnabled: true, localNodeEnabled: true, mode: "hub" } })
  );
  await page.route("**/api/hub/nodes", (route) =>
    route.fulfill({ json: { nodes, localNodeEnabled: true } })
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/hub");
  const title = page.getByRole("heading", { name: "主控总览台" });
  const lastSection = page.getByRole("heading", { name: "正在运行的对话" });
  await expect(page.getByRole("article")).toHaveCount(nodes.length);
  await expect(title).toBeInViewport();
  await expect(lastSection).not.toBeInViewport();
  const hub = page.getByRole("region", { name: "主控总览台" });
  await expect(hub).toHaveCSS("overflow-y", "auto");
  expect(await hub.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);

  if (browserName === "chromium") {
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 180, y: 680 }]
    });
    for (const y of [660, 620, 560, 480, 380, 270, 160]) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: 180, y }]
      });
    }
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await client.detach();
    await expect.poll(() => hub.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  }

  for (const size of [
    { width: 390, height: 844 },
    { width: 844, height: 390 }
  ]) {
    await page.setViewportSize(size);
    await hub.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(lastSection).toBeInViewport({ ratio: 1 });
    await expect(title).toBeInViewport({ ratio: 1 });
    await expect(page.locator("[data-omni-scrollbar]")).toHaveCount(0);
    expect(await hub.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
});
