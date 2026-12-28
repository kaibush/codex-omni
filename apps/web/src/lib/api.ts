import { appApiUrl } from "./deployment";

let csrf = "";
export const setCsrf = (value: string) => {
  csrf = value;
};
export const getCsrf = () => csrf;
export async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (csrf) headers.set("x-csrf-token", csrf);
  if (init.body != null && !headers.has("content-type"))
    headers.set("content-type", "application/json");
  const response = await fetch(appApiUrl(url), {
    ...init,
    credentials: "include",
    headers
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message ?? data.error ?? `HTTP ${response.status}`);
  return data as T;
}
function websocketUrl(path: string) {
  const url = new URL(appApiUrl(["", "api", path].join("/")), location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

export const wsUrl = () => websocketUrl("ws");
export const terminalWsUrl = () => websocketUrl("terminal/ws");
export const terminalChatWsUrl = () => websocketUrl("terminal-chat/ws");
export const desktopWsUrl = () => websocketUrl("desktop/ws");

export async function apiUpload<T>(url: string, body: BodyInit): Promise<T> {
  const headers = new Headers();
  if (csrf) headers.set("x-csrf-token", csrf);
  headers.set("content-type", "application/octet-stream");
  const response = await fetch(appApiUrl(url), {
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
  const response = await fetch(appApiUrl(url), { credentials: "include", headers });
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
  const response = await fetch(appApiUrl(url), { credentials: "include", headers });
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
