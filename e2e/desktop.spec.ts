import { expect, test } from "@playwright/test";
import { createServer } from "node:http";
import path from "node:path";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";

const screenshotDir = process.env.DESKTOP_SCREENSHOT_DIR?.trim() || "";

async function maybeScreenshot(
  page: import("@playwright/test").Page,
  filename: string
): Promise<void> {
  if (!screenshotDir) return;
  await page.screenshot({ path: path.join(screenshotDir, filename), fullPage: false });
}

test.describe("lightweight virtual desktop", () => {
  test("desktop lifecycle, persistence across tab switch, browser launch, and iOS mobile layout", async ({
    page,
    browser
  }) => {
    test.setTimeout(120_000);
    await ensureWorkspace(page);
    const { project, session, csrf } = await createChatSession(page);

    try {
      await page.goto(`/projects/${project.id}/sessions/${session.id}`);
      await page.getByRole("button", { name: "虚拟桌面" }).click();

      await expect(page.getByRole("heading", { name: "轻量虚拟桌面" })).toBeVisible();
      await expect(page.getByRole("button", { name: "启动轻量桌面" })).toBeEnabled();
      await maybeScreenshot(page, "desktop-stopped.png");

      await page.getByRole("button", { name: "启动轻量桌面" }).click();
      await expect(page.getByText("已连接", { exact: true })).toBeVisible({ timeout: 20_000 });
      const canvas = page.locator('[aria-label="虚拟桌面画布"] canvas');
      await expect(canvas).toBeVisible({ timeout: 15_000 });

      // Launch browser inside the virtual desktop so the VNC canvas renders live window content.
      const browserButton = page.getByRole("button", { name: "浏览器", exact: true });
      const urlInput = page.getByLabel("浏览器网址");
      const direct = page.getByRole("button", { name: "直连", exact: true });
      const workbenchUrl = new URL("/", page.url()).href;
      await browserButton.click();
      await expect(direct).toHaveAttribute("aria-pressed", "true");
      await urlInput.fill(workbenchUrl);
      await page.getByRole("button", { name: "打开", exact: true }).click();
      await page.waitForTimeout(2800);
      await maybeScreenshot(page, "desktop-running-browser.png");

      // A second Chrome invocation would silently keep the first process's proxy settings.
      const target = "http://desktop.test/proxy-check";
      let received = false;
      const proxy = createServer((req, res) => {
        if (req.url === target) received = true;
        res.end("ok");
      });
      await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
      try {
        const address = proxy.address();
        if (!address || typeof address === "string") throw new Error("Missing proxy port");
        const proxyServer = `http://127.0.0.1:${address.port}`;
        const proxyInput = page.getByLabel("代理地址");
        const restart = page.getByRole("button", { name: "重启并打开" });
        await browserButton.click();
        await page.getByRole("button", { name: "使用代理" }).click();
        await expect(proxyInput).toHaveValue("http://127.0.0.1:7890");
        await proxyInput.fill(proxyServer);
        await urlInput.fill(target);
        await restart.click();
        await expect.poll(() => received).toBe(true);

        await browserButton.click();
        await expect(proxyInput).toHaveValue(proxyServer);
        await proxyInput.fill(`${proxyServer}/`);
        await expect(page.getByRole("button", { name: "打开", exact: true })).toBeVisible();
        await direct.click();
        await urlInput.fill(workbenchUrl);
        await restart.click();
        await expect(urlInput).toBeHidden();
        await expect(canvas).toBeVisible();
      } finally {
        proxy.close();
      }

      // Switching away from Desktop tab disconnects viewer without stopping the backend desktop.
      await page.getByRole("button", { name: "对话", exact: true }).click();
      const statusAfterLeave = await apiJson<{
        status: string;
        display: string | null;
        browser: { proxyServer: string | null } | null;
      }>(page.request, "/api/desktop/status");
      expect(statusAfterLeave.status).toBe("running");
      expect(statusAfterLeave.display).toBeTruthy();
      expect(statusAfterLeave.browser).toEqual({ proxyServer: null });

      // Switch back and reconnect cleanly.
      await page.getByRole("button", { name: "虚拟桌面" }).click();
      await expect(page.getByText("已连接", { exact: true })).toBeVisible({ timeout: 15_000 });

      // Verify iOS mobile viewport (iPhone 14 Pro size 390x844, touch enabled).
      const iosContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
        storageState: await page.context().storageState()
      });
      try {
        const iosPage = await iosContext.newPage();
        await iosPage.goto(`/projects/${project.id}/sessions/${session.id}`);
        await iosPage.getByRole("button", { name: "桌面", exact: true }).click();

        await expect(iosPage.getByText("已连接", { exact: true })).toBeVisible({ timeout: 15_000 });
        await expect(iosPage.locator('[aria-label="虚拟桌面画布"] canvas')).toBeVisible({
          timeout: 15_000
        });
        await expect(iosPage.getByRole("button", { name: "点按缩放" })).toBeVisible();
        await expect(iosPage.getByRole("button", { name: "显示输入框" })).toBeVisible();
        await maybeScreenshot(iosPage, "ios-desktop-running.png");

        // Open unified TerminalChat-style composer & shortcut pad, verify >=16px font size (prevents iOS auto-zoom).
        await iosPage.getByRole("button", { name: "显示输入框" }).click();
        const imeInput = iosPage.getByRole("textbox", { name: "发送到桌面" });
        await expect(imeInput).toBeVisible();
        const fontSize = await imeInput.evaluate((el) =>
          Number.parseFloat(getComputedStyle(el).fontSize)
        );
        expect(fontSize).toBeGreaterThanOrEqual(16);

        await iosPage.getByRole("button", { name: "桌面快捷键" }).click();
        await expect(iosPage.getByRole("button", { name: "Ctrl", exact: true })).toBeVisible();

        const overflow = await iosPage.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth
        );
        expect(overflow).toBe(false);
        await maybeScreenshot(iosPage, "ios-desktop-keyboard.png");

        // Hide composer so portrait desktop fills the entire screen cleanly.
        await iosPage.getByRole("button", { name: "隐藏输入框" }).click();

        // Switch to 900x1440 iPhone portrait resolution and verify reconnect with vertical browser.
        const iosPageErrors: string[] = [];
        iosPage.on("pageerror", (error) => {
          console.log("[iosPage pageerror]", error.stack || error.message);
          iosPageErrors.push(error.message);
        });
        await iosPage.getByLabel("桌面分辨率").click();
        await iosPage.getByRole("option", { name: /900.*1440/ }).click();
        await iosPage.waitForTimeout(500);
        expect(iosPageErrors).toEqual([]);
        await expect
          .poll(async () => {
            const status = await apiJson<{ status: string; resolution: string }>(
              iosPage.request,
              "/api/desktop/status"
            );
            return `${status.status}:${status.resolution}`;
          })
          .toBe("running:900x1440");
        await expect(iosPage.getByText("已连接", { exact: true })).toBeVisible({ timeout: 20_000 });
        expect(iosPageErrors).toEqual([]);
        await apiJson(iosPage.request, "/api/desktop/browser", {
          method: "POST",
          csrf,
          data: { url: page.url().replace(/\/projects\/.*$/, "/") }
        });
        await iosPage.waitForTimeout(2800);
        await maybeScreenshot(iosPage, "ios-desktop-portrait.png");
      } finally {
        await iosContext.close();
      }

      // Ensure desktop page has fresh status and stop desktop cleanly via UI.
      await expect(page.getByRole("button", { name: "停止桌面" })).toBeVisible({ timeout: 15_000 });
      await page.getByRole("button", { name: "停止桌面" }).click();
      await expect(page.getByRole("heading", { name: "轻量虚拟桌面" })).toBeVisible({
        timeout: 15_000
      });
      const finalStatus = await apiJson<{ status: string }>(page.request, "/api/desktop/status");
      expect(finalStatus.status).toBe("stopped");
    } finally {
      await apiJson(page.request, "/api/desktop/stop", { method: "POST", csrf, data: {} }).catch(
        () => undefined
      );
    }
  });
});
