import { scopedAppearanceStorageKey } from "@/themes/appearance-sync";

export const DEFAULT_SESSION_TITLE = "新对话";
const PLACEHOLDERS = new Set([DEFAULT_SESSION_TITLE, "New session"]);

export function isPlaceholderSessionTitle(title: string) {
  return PLACEHOLDERS.has(title.trim()) || title.trim() === "";
}

export function titleFromFirstMessage(content: string, maxLength = 36) {
  const firstLine = content.replace(/\r/g, "").split("\n")[0]?.replace(/\s+/g, " ").trim() ?? "";
  if (!firstLine) return DEFAULT_SESSION_TITLE;
  const sentenceMatch = firstLine.match(/.*?[。！？.!?]/);
  const first = (sentenceMatch?.[0] ?? firstLine).replace(/[。！？.!?]+$/g, "").trim();
  const title = first || firstLine;
  if (title.length <= maxLength) return title;
  return `${title.slice(0, maxLength).trim()}…`;
}

export function resolveSessionTitle(title: string, firstUserMessage?: string | null) {
  if (firstUserMessage && isPlaceholderSessionTitle(title)) {
    return titleFromFirstMessage(firstUserMessage);
  }
  return title.trim() || DEFAULT_SESSION_TITLE;
}

export function listHistoricalSessions<T extends { title: string }>(sessions: T[]) {
  return sessions.filter((session) => !isPlaceholderSessionTitle(session.title));
}

export type SessionListSort = "created" | "updated";

const SESSION_SORT_KEY = "codex-omni:session-sort";

export function readSessionListSort(pathname?: string): SessionListSort {
  try {
    const key = scopedAppearanceStorageKey(SESSION_SORT_KEY, pathname);
    const raw =
      localStorage.getItem(key) ??
      (pathname === undefined ? localStorage.getItem(SESSION_SORT_KEY) : null);
    return raw === "updated" ? "updated" : "created";
  } catch {
    return "created";
  }
}

export function writeSessionListSort(sort: SessionListSort, pathname?: string) {
  try {
    const key = scopedAppearanceStorageKey(SESSION_SORT_KEY, pathname);
    localStorage.setItem(key, sort);
  } catch {
    // private browsing
  }
}

export function sessionRecency(session: {
  createdAt: number;
  updatedAt?: number;
  lastMessageAt?: number | null;
}) {
  return Math.max(session.createdAt, session.updatedAt ?? 0, session.lastMessageAt ?? 0);
}

export function sessionListTime(
  session: {
    createdAt: number;
    updatedAt?: number;
    lastMessageAt?: number | null;
  },
  sort: SessionListSort
) {
  return sort === "created" ? session.createdAt : sessionRecency(session);
}

export function sortSessions<
  T extends { createdAt: number; updatedAt?: number; lastMessageAt?: number | null }
>(sessions: T[], sort: SessionListSort) {
  return [...sessions].sort(
    (left, right) =>
      sessionListTime(right, sort) - sessionListTime(left, sort) ||
      sessionRecency(right) - sessionRecency(left) ||
      right.createdAt - left.createdAt
  );
}

export function sortSessionsByLatest<
  T extends { createdAt: number; updatedAt?: number; lastMessageAt?: number | null }
>(sessions: T[]) {
  return sortSessions(sessions, "updated");
}
