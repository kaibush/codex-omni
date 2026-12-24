/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkillsManagerPanel } from "./SkillsManagerPanel";

const apiMock = vi.fn();

vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args)
}));

// Lightweight native <select> stub for Radix Select so value changes can be asserted deterministically in jsdom
vi.mock("@/components/ui/select", () => ({
  Select: ({
    value,
    onValueChange,
    children
  }: {
    value?: string;
    onValueChange?: (v: string) => void;
    children: React.ReactNode;
  }) => (
    <select
      data-testid="mock-select"
      value={value ?? ""}
      onChange={(e) => onValueChange?.(e.target.value)}
    >
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => (
    <option value={value}>{children}</option>
  )
}));

let root: Root | null = null;

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  document.body.innerHTML = "";
  apiMock.mockReset();
});

describe("SkillsManagerPanel project & scope dropdown switching", () => {
  it("allows switching project filter and clearing to __none__ even when initialProjectId is set", async () => {
    apiMock.mockResolvedValue({
      skills: [],
      hostRoots: [],
      settings: { hostSyncEnabled: true, crossClientProjectSkills: true, customRoots: [] },
      summary: { total: 0, enabled: 0, managed: 0, host: 0, project: 0 }
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const projects = [
      { id: "proj-new-api", name: "new-api源码", path: "/srv/new-api", createdAt: 1, updatedAt: 1 },
      { id: "proj-games", name: "games", path: "/srv/games", createdAt: 1, updatedAt: 1 },
      { id: "proj-kaibush", name: "kaibush", path: "/srv/kaibush", createdAt: 1, updatedAt: 1 }
    ];

    await act(async () => {
      root!.render(
        <QueryClientProvider client={qc}>
          <SkillsManagerPanel
            projects={projects as never}
            providers={[]}
            initialProjectId="proj-new-api"
          />
        </QueryClientProvider>
      );
      await Promise.resolve();
    });

    const selects = host.querySelectorAll<HTMLSelectElement>('select[data-testid="mock-select"]');
    // First select is scopeType, second select is the project filter (with initialProjectId="proj-new-api")
    expect(selects.length).toBeGreaterThanOrEqual(2);
    const projectSelect = selects[1]!;
    expect(projectSelect.value).toBe("proj-new-api");

    // Switching to another project must actually stick (regression: previously snapped back to initialProjectId)
    await act(async () => {
      projectSelect.value = "proj-games";
      projectSelect.dispatchEvent(new Event("change", { bubbles: true }));
      await Promise.resolve();
    });
    expect(projectSelect.value).toBe("proj-games");
    expect(apiMock).toHaveBeenCalledWith(expect.stringContaining("projectId=proj-games"));

    // Switching to "__none__" (不限定工程) must clear projectId rather than snapping back to initialProjectId
    await act(async () => {
      projectSelect.value = "__none__";
      projectSelect.dispatchEvent(new Event("change", { bubbles: true }));
      await Promise.resolve();
    });
    expect(projectSelect.value).toBe("__none__");
    const lastCallUrl = String(apiMock.mock.calls.at(-1)?.[0] ?? "");
    expect(lastCallUrl).not.toContain("projectId=");
  });
});
