import { appApiUrl, nodeApiUrl } from "./deployment";

let csrf = "";
export const setCsrf = (value: string) => {
  csrf = value;
};
export const getCsrf = () => csrf;

async function requestJson<T>(resolvedUrl: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (csrf) headers.set("x-csrf-token", csrf);
  if (init.body != null && !headers.has("content-type"))
    headers.set("content-type", "application/json");
  const response = await fetch(resolvedUrl, {
    ...init,
    credentials: "include",
    headers
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message ?? data.error ?? `HTTP ${response.status}`);
  return data as T;
}

export async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  return requestJson<T>(nodeApiUrl(url), init);
}

export function cancelRun(sessionId: string, runId?: string) {
  return api<{ ok: boolean }>(`/api/runs/${encodeURIComponent(sessionId)}/cancel`, {
    method: "POST",
    body: JSON.stringify({ runId })
  });
}

export async function hubApi<T>(url: string, init: RequestInit = {}): Promise<T> {
  return requestJson<T>(appApiUrl(url), init);
}

export async function nodeApi<T>(
  nodeId: string,
  url: string,
  init: RequestInit = {}
): Promise<T> {
  return requestJson<T>(nodeApiUrl(url, nodeId), init);
}

function websocketUrl(path: string, nodeId?: string | null) {
  const url = new URL(nodeApiUrl(["", "api", path].join("/"), nodeId), location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

export const hubWsUrl = () => {
  const url = new URL(appApiUrl("/api/ws"), location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
};

export const wsUrl = (nodeId?: string | null) => websocketUrl("ws", nodeId);
export const terminalWsUrl = (nodeId?: string | null) => websocketUrl("terminal/ws", nodeId);
export const terminalChatWsUrl = (nodeId?: string | null) =>
  websocketUrl("terminal-chat/ws", nodeId);
export const desktopWsUrl = (nodeId?: string | null) => websocketUrl("desktop/ws", nodeId);

export async function apiUpload<T>(url: string, body: BodyInit): Promise<T> {
  const headers = new Headers();
  if (csrf) headers.set("x-csrf-token", csrf);
  headers.set("content-type", "application/octet-stream");
  const response = await fetch(nodeApiUrl(url), {
    method: "PUT",
    credentials: "include",
    headers,
    body
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      (data as { message?: string }).message ??
        (data as { error?: string }).error ??
        `HTTP ${response.status}`
    );
  return data as T;
}

export async function apiText(url: string) {
  const headers = new Headers();
  if (csrf) headers.set("x-csrf-token", csrf);
  const response = await fetch(nodeApiUrl(url), { credentials: "include", headers });
  const text = await response.text();
  if (!response.ok) {
    let message = text || `HTTP ${response.status}`;
    try {
      const data = JSON.parse(text) as { message?: string; error?: string };
      message = data.message ?? data.error ?? message;
    } catch {
      // keep the raw body
    }
    throw new Error(message);
  }
  return text;
}

export async function apiDownload(url: string, filename: string) {
  const headers = new Headers();
  if (csrf) headers.set("x-csrf-token", csrf);
  const response = await fetch(nodeApiUrl(url), { credentials: "include", headers });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(
      (data as { message?: string }).message ??
        (data as { error?: string }).error ??
        `HTTP ${response.status}`
    );
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
