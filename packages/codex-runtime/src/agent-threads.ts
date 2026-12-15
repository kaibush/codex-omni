type Fields = Record<string, unknown>;
type Rpc = (method: string, params: Fields, timeout: number) => Promise<Fields>;

function record(value: unknown): Fields {
  return value && typeof value === "object" ? (value as Fields) : {};
}

function asString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function extractReasoningText(item: Fields): string {
  const parts: string[] = [];
  const collect = (source: unknown) => {
    if (typeof source === "string") {
      if (source.trim()) parts.push(source);
      return;
    }
    if (!Array.isArray(source)) return;
    for (const entry of source) {
      if (typeof entry === "string" && entry.trim()) {
        parts.push(entry);
      } else if (entry && typeof entry === "object") {
        const text = asString((entry as Fields).text) || asString((entry as Fields).summary);
        if (text.trim()) parts.push(text);
      }
    }
  };
  collect(item.summary);
  if (!parts.length) collect(item.content);
  if (!parts.length) collect(item.text);
  return parts.join("\n").trim();
}

function describeItem(item: Fields) {
  switch (item.type) {
    case "agentMessage":
      return { tool: "subagent_message", output: item.text };
    case "reasoning": {
      const text = extractReasoningText(item);
      return text ? { tool: "subagent_reasoning", output: text } : null;
    }
    case "commandExecution":
      return { tool: "命令", command: item.command, output: item.aggregatedOutput };
    case "fileChange":
      return { tool: "文件变更", output: JSON.stringify(item.changes) };
    case "mcpToolCall":
    case "dynamicToolCall":
      return {
        tool: item.tool,
        output: JSON.stringify(item.result ?? item.contentItems ?? item.arguments)
      };
    case "webSearch":
      return { tool: "搜索", output: item.query };
    default:
      return null;
  }
}

export function createAgentThreads(
  rpc: Rpc,
  publish: (payload: Fields) => void,
  publishDelta?: (payload: Fields) => void
) {
  const children = new Map<string, string>();
  const pending = new Map<string, Promise<void>>();
  const snapshots = new Map<string, string>();
  const streamSnapshots = new Map<string, string>();
  const reasoningSources = new Map<string, "summary" | "raw">();
  const finished = new Set<string>();

  const emit = (itemId: string, payload: Fields) => {
    const signature = JSON.stringify(payload);
    if (snapshots.get(itemId) === signature) return;
    snapshots.set(itemId, signature);
    publish({ ...payload, itemId, subagent: true });
  };

  const emitDelta = (payload: Fields) => {
    publishDelta?.({ ...payload, at: Date.now() });
  };

  const read = async (threadId: string) => {
    const parent = children.get(threadId);
    if (!parent || parent === threadId) throw new Error("未知子代理");
    const result = await rpc("thread/read", { threadId, includeTurns: true }, 4000);
    const thread = record(result.thread);
    if (thread.id !== threadId || thread.parentThreadId !== parent)
      throw new Error("无法确认子代理归属");
    const turns = Array.isArray(thread.turns) ? thread.turns.map(record) : [];
    return { thread, turns };
  };

  const refresh = async (threadId: string) => {
    const { thread, turns } = await read(threadId);
    const latest = turns.at(-1);
    if (!latest) return;
    const meta = {
      agentThreadId: threadId,
      parentThreadId: thread.parentThreadId,
      nickname: thread.agentNickname,
      agentModel: thread.model,
      agentRole: thread.agentRole
    };
    const latestInProgress = String(latest.status) === "inProgress";
    for (const turn of turns) {
      for (const raw of Array.isArray(turn.items) ? turn.items : []) {
        const item = record(raw);
        if (
          item.type === "collabAgentToolCall" &&
          item.tool === "spawnAgent" &&
          Array.isArray(item.receiverThreadIds)
        ) {
          for (const id of item.receiverThreadIds) {
            if (typeof id !== "string" || children.has(id)) continue;
            children.set(id, threadId);
            emit(`child:${id}:spawn`, {
              tool: "spawn_agent",
              receiverThreadIds: [id],
              senderThreadId: threadId,
              prompt: item.prompt,
              status: item.status
            });
          }
        }
        const detail = describeItem(item);
        if (detail && item.id) {
          const itemKey = `child:${threadId}:${turn.id}:${item.id}`;
          const outputText = String(detail.output ?? "").slice(0, 16000);
          emit(itemKey, {
            ...meta,
            ...detail,
            output: outputText,
            status: item.status ?? "completed"
          });
          if (latestInProgress && turn === latest && String(item.status) === "inProgress") {
            const streamKind =
              item.type === "agentMessage"
                ? "message"
                : item.type === "reasoning"
                  ? "reasoning"
                  : item.type === "commandExecution"
                    ? "command"
                    : null;
            if (streamKind) {
              const streamSig = `${streamKind}:${outputText}:${asString(item.command)}`;
              if (streamSnapshots.get(itemKey) !== streamSig) {
                streamSnapshots.set(itemKey, streamSig);
                emitDelta({
                  agentThreadId: threadId,
                  kind: streamKind,
                  itemId: asString(item.id),
                  text: outputText,
                  ...(item.command ? { command: asString(item.command) } : {}),
                  status: "in_progress"
                });
              }
            }
          }
        }
      }
    }
    emit(`child:${threadId}:state`, {
      ...meta,
      tool: "subagent_state",
      status: latest.status,
      output: record(latest.error).message ?? ""
    });
    if (["interrupted", "failed", "completed"].includes(String(latest.status))) {
      finished.add(threadId);
      emitDelta({
        agentThreadId: threadId,
        kind: "state",
        status: String(latest.status)
      });
    }
  };

  const poll = () => {
    for (const id of children.keys()) {
      if (finished.has(id) || pending.has(id)) continue;
      pending.set(
        id,
        refresh(id)
          .catch(() => {})
          .finally(() => pending.delete(id))
      );
    }
  };

  return {
    observe(parent: string, tool: string, ids: string[]) {
      let wake = false;
      for (const id of ids) {
        if (tool === "spawn_agent" && id !== parent && !children.has(id)) {
          children.set(id, parent);
          wake = true;
        }
        if (["send_input", "resume_agent", "wait_agent", "close_agent"].includes(tool)) {
          finished.delete(id);
          wake = true;
        }
      }
      if (wake) poll();
    },
    handleNotification(method: string, params: Fields, rootThreadId?: string) {
      const thread = record(params.thread);
      const threadId = asString(params.threadId) || asString(thread.id);
      if (!threadId || threadId === rootThreadId) return false;

      if (method === "thread/started") {
        const parentId = asString(thread.parentThreadId);
        if (parentId && (parentId === rootThreadId || children.has(parentId))) {
          if (!children.has(threadId)) children.set(threadId, parentId);
          finished.delete(threadId);
          emitDelta({ agentThreadId: threadId, kind: "state", status: "running" });
          poll();
          return true;
        }
      }

      if (!children.has(threadId)) return false;

      if (method === "turn/started") {
        finished.delete(threadId);
        emitDelta({ agentThreadId: threadId, kind: "state", status: "running" });
        return true;
      }

      if (method === "turn/completed") {
        const turn = record(params.turn);
        emitDelta({
          agentThreadId: threadId,
          kind: "state",
          status: asString(turn.status) || "completed"
        });
        finished.delete(threadId);
        poll();
        return true;
      }

      if (method === "item/agentMessage/delta") {
        const delta = asString(params.delta);
        if (!delta) return true;
        emitDelta({
          agentThreadId: threadId,
          kind: "message",
          itemId: asString(params.itemId) || "message",
          delta
        });
        return true;
      }

      if (method === "item/reasoning/summaryPartAdded") {
        const itemId = asString(params.itemId) || "reasoning";
        const sourceKey = `${threadId}:${itemId}`;
        if (reasoningSources.get(sourceKey) === "raw") return true;
        reasoningSources.set(sourceKey, "summary");
        emitDelta({
          agentThreadId: threadId,
          kind: "reasoning",
          itemId,
          delta: "\n"
        });
        return true;
      }

      if (method === "item/reasoning/summaryTextDelta" || method === "item/reasoning/textDelta") {
        const delta = asString(params.delta);
        if (!delta) return true;
        const itemId = asString(params.itemId) || "reasoning";
        const sourceKey = `${threadId}:${itemId}`;
        const source = method === "item/reasoning/summaryTextDelta" ? "summary" : "raw";
        const locked = reasoningSources.get(sourceKey);
        if (locked && locked !== source) return true;
        reasoningSources.set(sourceKey, source);
        emitDelta({
          agentThreadId: threadId,
          kind: "reasoning",
          itemId,
          delta
        });
        return true;
      }

      if (method === "item/commandExecution/outputDelta") {
        const delta = asString(params.delta);
        if (!delta) return true;
        emitDelta({
          agentThreadId: threadId,
          kind: "command",
          itemId: asString(params.itemId) || "command",
          delta
        });
        return true;
      }

      if (method === "item/started") {
        const item = record(params.item);
        if (item.type === "commandExecution") {
          emitDelta({
            agentThreadId: threadId,
            kind: "command",
            itemId: asString(item.id) || "command",
            command: asString(item.command),
            status: "in_progress"
          });
        }
        return true;
      }

      if (method === "item/completed") {
        const item = record(params.item);
        emitDelta({
          agentThreadId: threadId,
          kind: "item_done",
          itemId: asString(item.id) || undefined
        });
        finished.delete(threadId);
        poll();
        return true;
      }

      return true;
    },
    poll,
    async drain() {
      if (!children.size) return;
      await Promise.all(pending.values());
      poll();
      await Promise.all(pending.values());
    },
    async stop(threadId: string) {
      const { turns } = await read(threadId);
      const turn = turns.at(-1);
      if (turn?.status !== "inProgress" || !turn.id) throw new Error("子代理当前没有运行中的任务");
      await rpc("turn/interrupt", { threadId, turnId: turn.id }, 5000);
      finished.delete(threadId);
      poll();
    }
  };
}
