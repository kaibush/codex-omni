/** @vitest-environment jsdom */
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { GitPanel } from "./GitPanel";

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
