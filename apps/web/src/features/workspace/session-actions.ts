import type { OmniSessionDeletionResult } from "@codex-omni/plugin-sdk";
import { api } from "@/lib/api";
import type { Session } from "@/types";

export function deleteSessionBatch(input: { ids: string[]; purgeSource: boolean }) {
  return api<OmniSessionDeletionResult>("/api/sessions/bulk-delete", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export function forkWorkspaceSession(sourceId: string, messageId?: string) {
  return api<Session>(`/api/sessions/${encodeURIComponent(sourceId)}/fork`, {
    method: "POST",
    body: JSON.stringify(messageId ? { messageId } : {})
  });
}
