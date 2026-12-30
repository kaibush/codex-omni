/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Provider } from "@/types";
import { defaultProviderIdForClient, NewSessionDialog } from "./NewSessionDialog";

const providers: Provider[] = [
  {
    id: "codex-old",
    name: "grok-4.7/example",
    kind: "codex",
    model: "grok-4.7",
    models: ["grok-4.7"],
    baseUrl: "https://api.example.test/v1",
    apiKey: "sk-old",
    configToml: null,
    authJson: null,
    messageEnvVars: {},
    isDefault: false,
    homeMode: "managed"
  },
  {
    id: "codex-default",
    name: "grok-4.7/newapi",
    kind: "codex",
    model: "grok-4.7",
    models: ["grok-4.7"],
    baseUrl: "https://newapi.example.com/v1",
    apiKey: "sk-new",
    configToml: null,
    authJson: null,
    messageEnvVars: {},
    isDefault: true,
    homeMode: "managed"
  },
  {
    id: "claude-other",
    name: "Claude Other",
    kind: "claude-code",
    model: "claude-opus-5-5",
    models: ["claude-opus-5-5"],
    baseUrl: null,
    apiKey: null,
    configToml: null,
    authJson: null,
    messageEnvVars: {},
    isDefault: false,
    homeMode: "managed"
  },
  {
    id: "claude-default",
    name: "Claude Default",
    kind: "claude-code",
    model: "grok-4.7",
    models: ["grok-4.7"],
    baseUrl: null,
    apiKey: null,
    configToml: null,
    authJson: null,
    messageEnvVars: {},
    isDefault: true,
    homeMode: "managed"
  }
];

describe("NewSessionDialog", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container?.remove();
    container = null;
  });

  it("resolves the default provider per client rather than the first item", () => {
    expect(defaultProviderIdForClient(providers, "codex")).toBe("codex-default");
    expect(defaultProviderIdForClient(providers, "claude-code")).toBe("claude-default");
  });

  it("preselects the default provider for the chosen client and passes it on confirm", () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    const onConfirm = vi.fn();
    const queryClient = new QueryClient();
    const project = { id: "omni", name: "codex-omni", displayPath: "/workspace/codex-omni" };
    queryClient.setQueryData(["sessions", project.id], []);

    act(() => {
      root?.render(
        <QueryClientProvider client={queryClient}>
          <NewSessionDialog
            open
            projects={[project]}
            initialProjectId={project.id}
            initialClient="codex"
            onOpenChange={() => undefined}
            providers={providers}
            providerNames={new Map(providers.map((p) => [p.id, p.name]))}
            busy={false}
            onConfirm={onConfirm}
          />
        </QueryClientProvider>
      );
    });

    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain("grok-4.7/newapi（默认）");

    const startBtn = [...document.body.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("开始全新对话")
    );
    expect(startBtn).toBeTruthy();
    act(() => {
      startBtn?.click();
    });
    expect(onConfirm).toHaveBeenCalledWith({
      projectId: project.id,
      source: null,
      client: "codex",
      providerId: "codex-default"
    });

    onConfirm.mockClear();
    const claudeBtn = [...document.body.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("Claude Code")
    );
    act(() => {
      claudeBtn?.click();
    });
    expect(dialog?.textContent).toContain("/workspace/codex-omni");
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain(
      "Claude Default（默认）"
    );
    act(() => {
      startBtn?.click();
    });
    expect(onConfirm).toHaveBeenCalledWith({
      projectId: project.id,
      source: null,
      client: "claude-code",
      providerId: "claude-default"
    });
  });
});
