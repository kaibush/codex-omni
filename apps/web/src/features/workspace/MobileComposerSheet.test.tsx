/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultWorkspaceSettings } from "./SettingsDialog";
import {
  MobileEffortSheet,
  MobileModelProviderSheet,
  MobileToolsSheet,
  mobileEffortChipLabel
} from "./MobileComposerSheet";
import type { Provider } from "@/types";

const sampleProviders: Provider[] = [
  {
    id: "p1",
    name: "OpenAI Relay",
    kind: "codex",
    model: "gpt-5.4",
    models: ["gpt-5.4", "gpt-5.3-codex", "o3-mini", "gpt-5-mini", "gpt-4.1", "o4-mini"],
    baseUrl: "https://example.com/v1",
    apiKey: "sk-test",
    configToml: null,
    authJson: null,
    messageEnvVars: {},
    isDefault: true,
    homeMode: "api-key"
  },
  {
    id: "p2",
    name: "Backup Codex",
    kind: "codex",
    model: "gpt-5.4",
    models: ["gpt-5.4"],
    baseUrl: "https://backup.example.com/v1",
    apiKey: "sk-backup",
    configToml: null,
    authJson: null,
    messageEnvVars: {},
    isDefault: false,
    homeMode: "api-key"
  }
];

describe("MobileComposerSheet", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let qc: QueryClient | null = null;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    qc?.clear();
    qc = null;
    container?.remove();
    container = null;
  });

  it("formats mobile reasoning effort chip labels for Codex and Claude Code", () => {
    const base = defaultWorkspaceSettings;
    expect(mobileEffortChipLabel("codex", { ...base, reasoningEffort: "" })).toBe("默认");
    expect(mobileEffortChipLabel("codex", { ...base, reasoningEffort: "none" })).toBe("关");
    expect(mobileEffortChipLabel("codex", { ...base, reasoningEffort: "high" })).toBe("高");
    expect(
      mobileEffortChipLabel("claude-code", { ...base, claude: { thinking: "disabled" } })
    ).toBe("关");
    expect(
      mobileEffortChipLabel("claude-code", {
        ...base,
        claude: { thinking: "adaptive", effort: "max" }
      })
    ).toBe("最高");
  });

  it("filters models with the search input and selects a model inside MobileModelProviderSheet", () => {
    qc = new QueryClient();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    const setModel = vi.fn();
    const setProviderId = vi.fn();
    const onClose = vi.fn();

    act(() => {
      root?.render(
        <QueryClientProvider client={qc!}>
          <MobileModelProviderSheet
            open
            onClose={onClose}
            clientType="codex"
            clientLocked={false}
            running={false}
            providerId="p1"
            setProviderId={setProviderId}
            providers={sampleProviders}
            selectedProvider={sampleProviders[0]}
            model="gpt-5.4"
            setModel={setModel}
            availableModels={sampleProviders[0]!.models!}
          />
        </QueryClientProvider>
      );
    });

    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain("OpenAI Relay");
    expect(dialog?.textContent).toContain("Backup Codex");

    const searchInput = document.body.querySelector(
      'input[aria-label="搜索模型"]'
    ) as HTMLInputElement;
    expect(searchInput).toBeTruthy();

    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(searchInput, "o4-mini");
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const modelButtons = [...document.body.querySelectorAll("button")].filter((btn) =>
      btn.textContent?.includes("o4-mini")
    );
    expect(modelButtons).toHaveLength(1);
    act(() => {
      modelButtons[0]?.click();
    });
    expect(setModel).toHaveBeenCalledWith("o4-mini");
    expect(onClose).toHaveBeenCalled();
  });

  it("updates reasoning effort from MobileEffortSheet", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    const onChange = vi.fn(async () => undefined);
    const onClose = vi.fn();

    act(() => {
      root?.render(
        <MobileEffortSheet
          open
          onClose={onClose}
          clientType="codex"
          settings={defaultWorkspaceSettings}
          onChange={onChange}
        />
      );
    });

    const highButton = [...document.body.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("思考 · 高")
    );
    expect(highButton).toBeTruthy();
    act(() => {
      highButton?.click();
    });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ reasoningEffort: "high" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("closes the drawer when switching providers in an active conversation and keeps it open before messages exist", () => {
    qc = new QueryClient();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    const setProviderId = vi.fn();
    const onClose = vi.fn();

    act(() => {
      root?.render(
        <QueryClientProvider client={qc!}>
          <MobileModelProviderSheet
            open
            onClose={onClose}
            clientType="codex"
            clientLocked
            hasConversation
            running={false}
            providerId="p1"
            setProviderId={setProviderId}
            providers={sampleProviders}
            selectedProvider={sampleProviders[0]}
            model="gpt-5.4"
            setModel={() => undefined}
            availableModels={sampleProviders[0]!.models!}
          />
        </QueryClientProvider>
      );
    });

    const backupBtn = [...document.body.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("Backup Codex")
    );
    expect(backupBtn).toBeTruthy();
    act(() => {
      backupBtn?.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(setProviderId).toHaveBeenCalledWith("p2");

    setProviderId.mockClear();
    onClose.mockClear();

    act(() => {
      root?.render(
        <QueryClientProvider client={qc!}>
          <MobileModelProviderSheet
            open
            onClose={onClose}
            clientType="codex"
            clientLocked={false}
            hasConversation={false}
            running={false}
            providerId="p1"
            setProviderId={setProviderId}
            providers={sampleProviders}
            selectedProvider={sampleProviders[0]}
            model="gpt-5.4"
            setModel={() => undefined}
            availableModels={sampleProviders[0]!.models!}
          />
        </QueryClientProvider>
      );
    });

    const backupBtnFresh = [...document.body.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("Backup Codex")
    );
    act(() => {
      backupBtnFresh?.click();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(setProviderId).toHaveBeenCalledWith("p2");
  });

  it("exposes full permissions, send mode, and failure retry settings inside MobileToolsSheet", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    const onChange = vi.fn(async () => undefined);
    const onClose = vi.fn();

    act(() => {
      root?.render(
        <MobileToolsSheet
          open
          onClose={onClose}
          clientType="codex"
          settings={defaultWorkspaceSettings}
          onChange={onChange}
          canEnhance
          onEnhance={() => undefined}
          onAttach={() => undefined}
          homePath="/home/dev/.codex"
        />
      );
    });

    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain("审批策略");
    expect(dialog?.textContent).toContain("允许命令访问网络");
    expect(dialog?.textContent).toContain("CODEX_HOME");

    const fullAutoBtn = [...document.body.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("全自动")
    );
    expect(fullAutoBtn).toBeTruthy();
    act(() => {
      fullAutoBtn?.click();
    });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ approvalPolicy: "never" }));

    const sendTab = [...document.body.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("发送")
    );
    expect(sendTab).toBeTruthy();
    act(() => {
      sendTab?.click();
    });
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain("消息发送方式");
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain("启用继续执行提示词");

    const retryTab = [...document.body.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("重试")
    );
    expect(retryTab).toBeTruthy();
    act(() => {
      retryTab?.click();
    });
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain("失败后自动重试");
  });

  it("renders a floating anchored popover on desktop viewports with the same model search and Escape close", () => {
    qc = new QueryClient();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    const anchor = document.createElement("button");
    document.body.append(anchor);
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({
        matches: true,
        media: "(min-width: 640px)",
        addEventListener: () => undefined,
        removeEventListener: () => undefined
      })
    });

    const onClose = vi.fn();
    try {
      act(() => {
        root?.render(
          <QueryClientProvider client={qc!}>
            <MobileModelProviderSheet
              open
              onClose={onClose}
              anchorRef={{ current: anchor }}
              clientType="codex"
              clientLocked={false}
              running={false}
              providerId="p1"
              setProviderId={() => undefined}
              providers={sampleProviders}
              selectedProvider={sampleProviders[0]}
              model="gpt-5.4"
              setModel={() => undefined}
              availableModels={sampleProviders[0]!.models!}
            />
          </QueryClientProvider>
        );
      });

      const dialog = document.body.querySelector('[role="dialog"]');
      expect(dialog).toBeTruthy();
      expect(dialog?.textContent).toContain("OpenAI Relay");
      expect(document.body.querySelector('input[aria-label="搜索模型"]')).toBeTruthy();

      act(() => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: originalMatchMedia
      });
      anchor.remove();
    }
  });
});
