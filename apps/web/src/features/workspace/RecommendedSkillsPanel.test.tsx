/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SkillCatalogEntry } from "@codex-omni/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecommendedSkillsPanel } from "./RecommendedSkillsPanel";

const apiMock = vi.fn();
vi.mock("@/lib/api", () => ({ api: (...args: unknown[]) => apiMock(...args) }));

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  apiMock.mockReset();
  vi.restoreAllMocks();
});

function entry(slug: string, source: "managed" | "host" = "managed") {
  return { slug, source, globalEnabled: true } as SkillCatalogEntry;
}

async function render(skills: SkillCatalogEntry[] = []) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const onChanged = vi.fn().mockResolvedValue(undefined);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root!.render(
      <QueryClientProvider client={queryClient}>
        <RecommendedSkillsPanel skills={skills} loading={false} onChanged={onChanged} />
      </QueryClientProvider>
    );
  });
  return { host, onChanged };
}

describe("recommended frontend skills", () => {
  it("installs only the selected canonical skill without overwriting or enabling it", async () => {
    apiMock.mockResolvedValue({ imported: ["taste-skill"], skipped: [] });
    const { host, onChanged } = await render([entry("impeccable")]);
    const installed = host.querySelector<HTMLButtonElement>(
      'button[aria-label="已安装 Impeccable"]'
    );
    expect(installed?.disabled).toBe(true);
    await act(async () =>
      host.querySelector<HTMLButtonElement>('button[aria-label="安装 Taste Skill"]')!.click()
    );
    expect(apiMock).toHaveBeenCalledTimes(1);
    expect(apiMock.mock.calls[0]?.[0]).toBe("/api/skills/import/git");
    expect(JSON.parse(apiMock.mock.calls[0]?.[1].body)).toEqual({
      repoUrl: "https://github.com/Leonxlnx/taste-skill",
      sourcePaths: ["skills/taste-skill"],
      clientCompat: "all",
      enabledGlobal: false,
      overwrite: false
    });
    expect(onChanged).toHaveBeenCalledOnce();
    const reference = host.querySelector<HTMLAnchorElement>(
      'a[href="https://github.com/VoltAgent/awesome-design-md"]'
    );
    expect(reference?.textContent).toContain("awesome-design-md");
  });

  it("can complete an Emil installation without importing unrelated skills", async () => {
    apiMock.mockResolvedValue({ imported: ["improve-animations"], skipped: ["emil-design-eng"] });
    const { host } = await render([entry("emil-design-eng")]);
    const button = host.querySelector<HTMLButtonElement>(
      'button[aria-label="安装 Emil · 动效与微交互"]'
    )!;
    expect(button.textContent).toContain("补齐安装");
    await act(async () => button.click());
    expect(JSON.parse(apiMock.mock.calls[0]?.[1].body).sourcePaths).toEqual([
      "skills/emil-design-eng",
      "skills/improve-animations"
    ]);
  });

  it("uninstalls a managed overlap only after the user confirms", async () => {
    apiMock.mockResolvedValue({ deleted: true });
    const { host, onChanged } = await render([entry("frontend-design")]);
    const button = [...host.querySelectorAll("button")].find((item) =>
      item.textContent?.includes("卸载 frontend-design")
    )!;
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await act(async () => button.click());
    expect(apiMock).not.toHaveBeenCalled();
    await act(async () => button.click());
    expect(apiMock).toHaveBeenCalledWith("/api/skills/frontend-design", { method: "DELETE" });
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it("offers global disablement for host skills without a host delete action", async () => {
    apiMock.mockResolvedValue({});
    const { host } = await render([entry("frontend-design", "host")]);
    expect(host.textContent).not.toContain("卸载 frontend-design");
    const button = [...host.querySelectorAll("button")].find(
      (item) => item.textContent === "禁用 frontend-design"
    )!;
    await act(async () => button.click());
    expect(apiMock.mock.calls[0]?.[0]).toBe("/api/skills/bindings");
    expect(JSON.parse(apiMock.mock.calls[0]?.[1].body)).toEqual({
      scopeType: "global",
      scopeId: "global",
      skillSlug: "frontend-design",
      mode: "disable"
    });
  });
});
