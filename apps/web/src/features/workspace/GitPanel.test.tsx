/** @vitest-environment jsdom */
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { GitPanel } from "./GitPanel";

vi.mock("@/lib/clipboard", () => ({
  copyTextToClipboard: vi.fn(async () => true)
}));
import { copyTextToClipboard } from "@/lib/clipboard";

vi.mock("./GitDiffView", () => ({ GitDiffView: () => null }));
vi.mock("@/components/ui/select", async () => {
  const { createElement, Fragment } = await import("react");
  return {
    Select: ({ value, onValueChange, children, disabled }: any) =>
      createElement(
        "select",
        { value, disabled, onChange: (event: any) => onValueChange(event.target.value) },
        children
      ),
    SelectItem: ({ value, children }: any) => createElement("option", { value }, children),
    SelectContent: ({ children }: any) => createElement(Fragment, null, children),
    SelectGroup: ({ children }: any) => createElement(Fragment, null, children),
    SelectTrigger: () => null,
    SelectValue: () => null
  };
});

let root: Root | undefined;
afterEach(() => {
  root?.unmount();
  document.body.innerHTML = "";
  localStorage.clear();
  vi.unstubAllGlobals();
});

it("restores the chosen repository, switches operations and opens project-relative files", async () => {
  const repositories = [
    { path: "/workspace/one", relativePath: "one", name: "one" },
    { path: "/workspace/two", relativePath: "two", name: "two" }
  ];
  localStorage.setItem("git-repository:project", "/workspace/two");
  const requests: Array<{ url: string; method: string }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, "http://localhost");
      requests.push({ url: String(url), method: init?.method ?? "GET" });
      let data: unknown;
      if (url.pathname.endsWith("/repositories")) data = { repositories, truncated: false };
      else if (url.pathname.endsWith("/status"))
        data = {
          isRepository: true,
          branch: "main",
          files: [
            {
              path: "src/a.ts",
              indexStatus: "?",
              worktreeStatus: "?",
              staged: false,
              unstaged: true
            }
          ]
        };
      else if (url.pathname.endsWith("/operations")) data = [];
      else if (url.pathname.endsWith("/stage")) data = { ok: true };
      else throw new Error(`Unexpected request: ${url}`);
      return new Response(JSON.stringify(data), {
        headers: { "content-type": "application/json" }
      });
    })
  );
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const openFile = vi.fn();
  root.render(
    <GitPanel
      project={{
        id: "project",
        name: "workspace",
        realPath: "/workspace",
        displayPath: "/workspace",
        providerId: null,
        createdAt: 0,
        updatedAt: 0
      }}
      onOpenFile={openFile}
    />
  );
  await vi.waitFor(() => expect(container.querySelector("select")?.value).toBe("/workspace/two"));
  const select = container.querySelector("select")!;
  select.value = "/workspace/one";
  select.dispatchEvent(new Event("change", { bubbles: true }));
  await vi.waitFor(() => {
    expect(container.querySelector("select")?.value).toBe("/workspace/one");
    expect(container.querySelector("select")?.disabled).toBe(false);
  });
  expect(localStorage.getItem("git-repository:project")).toBe("/workspace/one");
  (container.querySelector('[title="在编辑器打开"]') as HTMLButtonElement).click();
  expect(openFile).toHaveBeenCalledWith("one/src/a.ts", 1);
  (container.querySelector('[title="暂存"]') as HTMLButtonElement).click();
  await vi.waitFor(() =>
    expect(
      requests.some(
        (request) =>
          request.method === "POST" && request.url.includes("/stage?repository=%2Fworkspace%2Fone")
      )
    ).toBe(true)
  );
  expect(
    requests.some((request) => request.url.includes("/status?repository=%2Fworkspace%2Ftwo"))
  ).toBe(true);
});

it("displays commit times in Asia/Shanghai and supports copying commit IDs, time, summary and paths", async () => {
  vi.mocked(copyTextToClipboard).mockClear();
  const fullHash = "e09718a1234567890abcdef1234567890abcdef1";
  const parentHash = "a1b2c3d9876543210fedcba9876543210fedcba9";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input, "http://localhost");
      let data: unknown;
      if (url.pathname.endsWith("/repositories")) {
        data = { repositories: [{ path: "/workspace", relativePath: ".", name: "workspace" }], truncated: false };
      } else if (url.pathname.endsWith("/status")) {
        data = { isRepository: true, branch: "master", files: [] };
      } else if (url.pathname.endsWith("/operations")) {
        data = [];
      } else if (url.pathname.endsWith("/log")) {
        data = {
          commits: [
            {
              hash: fullHash,
              shortHash: "e09718a",
              author: "kaibush",
              date: "2026-12-16T04:50:27Z",
              subject: "新增轻量虚拟桌面功能"
            }
          ],
          hasMore: false
        };
      } else if (url.pathname.endsWith(`/commit/${fullHash}`)) {
        data = {
          hash: fullHash,
          shortHash: "e09718a",
          author: "kaibush",
          date: "2026-12-16T04:50:27Z",
          subject: "新增轻量虚拟桌面功能",
          body: "支持 iOS 竖屏适配",
          parents: [parentHash],
          files: [{ status: "M", path: "apps/web/src/features/workspace/GitPanel.tsx" }]
        };
      } else {
        throw new Error(`Unexpected request: ${url}`);
      }
      return new Response(JSON.stringify(data), {
        headers: { "content-type": "application/json" }
      });
    })
  );

  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  root.render(
    <GitPanel
      project={{
        id: "project",
        name: "workspace",
        realPath: "/workspace",
        displayPath: "/workspace",
        providerId: null,
        createdAt: 0,
        updatedAt: 0
      }}
    />
  );

  const historyTab = await vi.waitFor(() => {
    const btn = Array.from(container.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes("历史")
    );
    expect(btn).toBeTruthy();
    return btn as HTMLButtonElement;
  });
  historyTab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  historyTab.click();

  await vi.waitFor(() => expect(container.textContent).toContain("12-16 12:50"));
  const commitRowBtn = Array.from(container.querySelectorAll("button")).find((el) =>
    el.textContent?.includes("新增轻量虚拟桌面功能")
  ) as HTMLButtonElement;
  commitRowBtn.click();
  await vi.waitFor(() => expect(container.textContent).toContain("2026-12-16 12:50:27 (上海)"));

  (container.querySelector('[aria-label="复制提交 e09718a ID"]') as HTMLButtonElement).click();
  (container.querySelector(`[title="点击复制完整记录 ID：${fullHash}"]`) as HTMLButtonElement).click();
  (container.querySelector('[title="点击复制短 ID：e09718a"]') as HTMLButtonElement).click();
  (container.querySelector('[title*="点击复制上海时间"]') as HTMLButtonElement).click();
  (container.querySelector('[aria-label="复制父提交 a1b2c3d ID"]') as HTMLButtonElement).click();
  (
    container.querySelector(
      '[aria-label="复制路径 apps/web/src/features/workspace/GitPanel.tsx"]'
    ) as HTMLButtonElement
  ).click();
  (container.querySelector('[title="复制完整记录摘要"]') as HTMLButtonElement).click();

  await vi.waitFor(() => expect(copyTextToClipboard).toHaveBeenCalledTimes(7));
  expect(vi.mocked(copyTextToClipboard).mock.calls.map((c) => c[0])).toEqual([
    fullHash,
    fullHash,
    "e09718a",
    "2026-12-16 12:50:27",
    parentHash,
    "apps/web/src/features/workspace/GitPanel.tsx",
    `commit ${fullHash}\nAuthor: kaibush\nDate: 2026-12-16 12:50:27 (Asia/Shanghai)\n\n新增轻量虚拟桌面功能\n\n支持 iOS 竖屏适配`
  ]);
});
