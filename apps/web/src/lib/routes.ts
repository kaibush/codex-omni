import { getActiveNodeId, isRemoteNodeId } from "./node-scope";

const HUB_GLOBAL_SETTINGS_SECTIONS = new Set(["nodes", "templates", "account"]);

export function isHubGlobalSettingsSection(section?: string | null): boolean {
  return Boolean(section && HUB_GLOBAL_SETTINGS_SECTIONS.has(section));
}

// The Hub still owns its UI even when it doesn't run a local workspace.
export function isAppearanceOrPluginSection(section?: string): boolean {
  return section === "appearance" || section === "plugins";
}

export function hubPath(): string {
  return "/hub";
}

export function nodeHomePath(nodeId?: string | null): string {
  const target = nodeId !== undefined ? nodeId : getActiveNodeId();
  if (isRemoteNodeId(target)) {
    return `/nodes/${encodeURIComponent(target!.trim())}`;
  }
  return "/";
}

export function workspacePath(
  projectId?: string | null,
  sessionId?: string | null,
  nodeId?: string | null
): string {
  const target = nodeId !== undefined ? nodeId : getActiveNodeId();
  const prefix = isRemoteNodeId(target) ? `/nodes/${encodeURIComponent(target!.trim())}` : "";
  if (!projectId) return prefix || "/";
  const project = `${prefix}/projects/${encodeURIComponent(projectId)}`;
  if (!sessionId) return project;
  return `${project}/sessions/${encodeURIComponent(sessionId)}`;
}

export function settingsPath(section = "system-info", nodeId?: string | null): string {
  const encodedSection = encodeURIComponent(section);
  if (isHubGlobalSettingsSection(section)) {
    return `/settings/${encodedSection}`;
  }
  const target = nodeId !== undefined ? nodeId : getActiveNodeId();
  if (isRemoteNodeId(target)) {
    return `/nodes/${encodeURIComponent(target!.trim())}/settings/${encodedSection}`;
  }
  return `/settings/${encodedSection}`;
}

export function desktopPath(nodeId?: string | null): string {
  const target = nodeId !== undefined ? nodeId : getActiveNodeId();
  if (isRemoteNodeId(target)) {
    return `/nodes/${encodeURIComponent(target!.trim())}/desktop`;
  }
  return "/desktop";
}

export function defaultWorkspaceView(_sessionId?: string | null): "chat" | "files" {
  return "chat";
}
