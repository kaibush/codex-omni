type Fields = Record<string, unknown>;
type Rpc = (method: string, params: Fields, timeout: number) => Promise<Fields>;

function record(value: unknown): Fields {
  return value && typeof value === "object" ? (value as Fields) : {};
}

function describeItem(item: Fields) {
  switch (item.type) {
    case "agentMessage":
      return { tool: "subagent_message", output: item.text };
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

export function createAgentThreads(rpc: Rpc, publish: (payload: Fields) => void) {
  const children = new Map<string, string>();
  const pending = new Map<string, Promise<void>>();
  const snapshots = new Map<string, string>();
  const finished = new Set<string>();
  const emit = (itemId: string, payload: Fields) => {
    const signature = JSON.stringify(payload);
    if (snapshots.get(itemId) === signature) return;
    snapshots.set(itemId, signature);
    publish({ ...payload, itemId, subagent: true });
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
        if (detail && item.id)
          emit(`child:${threadId}:${turn.id}:${item.id}`, {
            ...meta,
            ...detail,
            output: String(detail.output ?? "").slice(0, 16000),
            status: item.status ?? "completed"
          });
      }
    }
    emit(`child:${threadId}:state`, {
      ...meta,
      tool: "subagent_state",
      status: latest.status,
      output: record(latest.error).message ?? ""
    });
    if (["interrupted", "failed", "completed"].includes(String(latest.status)))
      finished.add(threadId);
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
