/** @vitest-environment jsdom */
import { act, useRef, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultWorkspaceSettings } from "./SettingsDialog";
import { WorkspaceComposer } from "./WorkspaceComposer";
import { SLASH_COMMANDS } from "./composer-mentions";
import type { Provider, QueuedTurn } from "@/types";
import type { FileSearchMatch } from "./file-workspace";

vi.mock("./ChatPreview", () => ({
  useChatPreview: () => ({ open: vi.fn(), project: undefined })
}));
vi.mock("./PromptEnhanceDialog", () => ({ PromptEnhanceDialog: () => null }));
vi.mock("./PromptTemplatePicker", () => ({ PromptTemplatePicker: () => null }));
vi.mock("./MobileComposerSheet", () => ({
  MobileEffortSheet: () => null,
  MobileModelProviderSheet: () => null,
  MobileToolsSheet: () => null,
  mobileEffortChipLabel: () => "高"
}));
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: () => null
}));

const provider: Provider = {
  id: "p1",
  name: "OpenAI Relay",
  kind: "codex",
  model: "gpt-5.4",
  models: ["gpt-5.4"],
  baseUrl: "https://example.com/v1",
  apiKey: "sk-test",
  configToml: null,
  authJson: null,
  messageEnvVars: {},
  isDefault: true,
  homeMode: "api-key"
};

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
});

function ComposerHarness({
  initialInput = "",
  initialSlashOpen = false,
  initialMentionRange = null,
  initialMentionItems = [],
  promptHistory = [],
  queuedTurns = [],
  restoreQueuedTurn = vi.fn(),
  onSend = vi.fn()
}: {
  initialInput?: string;
  initialSlashOpen?: boolean;
  initialMentionRange?: { start: number; query: string } | null;
  initialMentionItems?: FileSearchMatch[];
  promptHistory?: string[];
  queuedTurns?: QueuedTurn[];
  restoreQueuedTurn?: (item: QueuedTurn) => void;
  onSend?: () => void;
}) {
  const [input, setInput] = useState(initialInput);
  const [slashOpen, setSlashOpen] = useState(initialSlashOpen);
  const [mentionRange, setMentionRange] = useState<{ start: number; query: string } | null>(
    initialMentionRange
  );
  const [mentionItems, setMentionItems] = useState<FileSearchMatch[]>(initialMentionItems);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const attachInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <WorkspaceComposer
      agents={[]}
      workspaceView="chat"
      activeSession={{ id: "s1" }}
      dragActive={false}
      setDragActive={vi.fn()}
      addAttachments={vi.fn()}
      queuedTurns={queuedTurns}
      runState={null}
      editingQueueId=""
      queueDraft=""
      setQueueDraft={vi.fn()}
      setEditingQueueId={vi.fn()}
      updateQueuedTurn={vi.fn()}
      removeQueuedTurn={vi.fn()}
      moveQueuedTurn={vi.fn()}
      insertQueuedTurn={vi.fn()}
      restoreQueuedTurn={restoreQueuedTurn}
      insertingQueueId=""
      selectedProvider={provider}
      mentionRange={mentionRange}
      slashOpen={slashOpen}
      slashCommands={[...SLASH_COMMANDS]}
      onSlashAction={vi.fn()}
      input={input}
      setInput={setInput}
      inputRef={inputRef}
      mentionItems={mentionItems}
      setMentionRange={setMentionRange}
      setMentionItems={setMentionItems}
      setSlashOpen={setSlashOpen}
      attachments={[]}
      setAttachments={vi.fn()}
      attachError=""
      preparingAttachments={false}
      attachInputRef={attachInputRef}
      projectId="proj-1"
      providerId="p1"
      setProviderId={vi.fn()}
      providers={[provider]}
      connection="connected"
      reconnectAttempt={0}
      runtimeClientHome={undefined}
      workspaceSettings={defaultWorkspaceSettings}
      approvalNotice={null}
      pendingApprovalsCount={0}
      contextEstimate=""
      activeSheet="none"
      openPanel={vi.fn()}
      saveWorkspaceSettings={async () => undefined}
      model="gpt-5.4"
      setModel={vi.fn()}
      availableModels={["gpt-5.4"]}
      cancelTurn={vi.fn()}
      blockReason={null}
      send={onSend}
      sendNotice=""
      activeProject={undefined}
      promptHistory={promptHistory}
    />
  );
}

describe("WorkspaceComposer keyboard and mobile polish", () => {
  it("navigates slash completions with ArrowDown/Enter without triggering send", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const onSend = vi.fn();

    act(() => {
      root!.render(
        <ComposerHarness initialInput="/" initialSlashOpen={true} onSend={onSend} />
      );
    });

    const options = Array.from(host.querySelectorAll('[role="option"]'));
    expect(options.length).toBeGreaterThan(1);
    expect(options[0]!.getAttribute("aria-selected")).toBe("true");
    const secondName = options[1]!.querySelector("span")?.textContent ?? "";

    const textarea = host.querySelector("textarea")!;
    act(() => {
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    const updatedOptions = Array.from(host.querySelectorAll('[role="option"]'));
    expect(updatedOptions[1]!.getAttribute("aria-selected")).toBe("true");

    act(() => {
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea.value).toBe(`${secondName} `);
    expect(host.querySelector('[role="listbox"]')).toBeNull();
  });

  it("dismisses @ mention suggestions cleanly on Escape", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    act(() => {
      root!.render(
        <ComposerHarness
          initialInput="@src"
          initialMentionRange={{ start: 0, query: "src" }}
          initialMentionItems={[{ kind: "name", type: "file", path: "src/index.ts" }]}
        />
      );
    });

    expect(host.querySelector('[role="listbox"]')).not.toBeNull();
    const textarea = host.querySelector("textarea")!;
    act(() => {
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(host.querySelector('[role="listbox"]')).toBeNull();
    expect(textarea.value).toBe("@src");
  });

  it("recalls previous prompts with ArrowUp/ArrowDown when empty and reveals mobile enhance on input", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    act(() => {
      root!.render(
        <ComposerHarness
          initialInput=""
          promptHistory={["最近一条提问", "更早一条提问"]}
        />
      );
    });

    const enhanceEmpty = host.querySelector('button[aria-label="强化提示词"]') as HTMLButtonElement;
    expect(enhanceEmpty.className).toContain("hidden");

    const textarea = host.querySelector("textarea")!;
    act(() => {
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    });
    expect(textarea.value).toBe("最近一条提问");
    const enhanceFilled = host.querySelector('button[aria-label="强化提示词"]') as HTMLButtonElement;
    expect(enhanceFilled.className).not.toContain("hidden");

    act(() => {
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    });
    expect(textarea.value).toBe("更早一条提问");

    act(() => {
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(textarea.value).toBe("最近一条提问");

    act(() => {
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(textarea.value).toBe("");
  });

  it("offers a control that returns a queued message to the composer", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const restoreQueuedTurn = vi.fn();
    const queued = {
      id: "q1",
      sessionId: "s1",
      projectId: "proj-1",
      providerId: "p1",
      message: "expanded",
      options: { displayMessage: "待发的问题" },
      createdAt: 1,
      updatedAt: 1
    };

    act(() => {
      root!.render(
        <ComposerHarness queuedTurns={[queued]} restoreQueuedTurn={restoreQueuedTurn} />
      );
    });

    const button = host.querySelector('button[aria-label="放回输入框"]') as HTMLButtonElement;
    expect(button).not.toBeNull();
    act(() => {
      button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(restoreQueuedTurn).toHaveBeenCalledWith(queued);
  });
});
