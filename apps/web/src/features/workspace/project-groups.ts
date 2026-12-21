import type { Project, ProjectGroup } from "@/types";
import { scopedAppearanceStorageKey } from "@/themes/appearance-sync";

export type SidebarProjectViewMode = "flat" | "grouped";

export const SIDEBAR_PROJECT_VIEW_STORAGE_KEY = "codex-omni:sidebar-project-view:v1";
export const UNGROUPED_COLLAPSED_STORAGE_KEY = "codex-omni:sidebar-ungrouped-collapsed:v1";
export const UNGROUPED_SECTION_ID = "__ungrouped__";

export const PROJECT_GROUP_COLORS = [
  { value: "#6366f1", label: "靛蓝" },
  { value: "#0ea5e9", label: "天蓝" },
  { value: "#10b981", label: "翠绿" },
  { value: "#f59e0b", label: "琥珀" },
  { value: "#f43f5e", label: "玫红" },
  { value: "#8b5cf6", label: "紫罗兰" },
  { value: "#06b6d4", label: "青色" },
  { value: "#f97316", label: "橙色" },
  { value: "#ec4899", label: "粉红" },
  { value: "#64748b", label: "石板灰" }
] as const;

export const PROJECT_GROUP_ICONS = [
  { id: "layers", label: "默认分组" },
  { id: "rocket", label: "核心产品" },
  { id: "briefcase", label: "客户项目" },
  { id: "wrench", label: "工具基建" },
  { id: "flask", label: "实验探索" },
  { id: "sparkles", label: "AI / 创意" },
  { id: "globe", label: "Web / 站点" },
  { id: "archive", label: "归档备用" }
] as const;

export type ProjectGroupIconId = (typeof PROJECT_GROUP_ICONS)[number]["id"];

export type GroupedProjectSection = {
  id: string;
  name: string;
  color: string;
  icon: string | null;
  collapsed: boolean;
  isUngrouped: boolean;
  group: ProjectGroup | null;
  projects: Project[];
};

export function readSidebarProjectViewMode(pathname?: string): SidebarProjectViewMode {
  try {
    const key = scopedAppearanceStorageKey(SIDEBAR_PROJECT_VIEW_STORAGE_KEY, pathname);
    return globalThis.localStorage?.getItem(key) === "grouped" ? "grouped" : "flat";
  } catch {
    return "flat";
  }
}

export function writeSidebarProjectViewMode(mode: SidebarProjectViewMode, pathname?: string) {
  try {
    const key = scopedAppearanceStorageKey(SIDEBAR_PROJECT_VIEW_STORAGE_KEY, pathname);
    globalThis.localStorage?.setItem(key, mode);
  } catch {
    // Ignore private mode storage failures.
  }
}

export function readUngroupedCollapsed(pathname?: string): boolean {
  try {
    const key = scopedAppearanceStorageKey(UNGROUPED_COLLAPSED_STORAGE_KEY, pathname);
    return globalThis.localStorage?.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function writeUngroupedCollapsed(collapsed: boolean, pathname?: string) {
  try {
    const key = scopedAppearanceStorageKey(UNGROUPED_COLLAPSED_STORAGE_KEY, pathname);
    globalThis.localStorage?.setItem(key, collapsed ? "1" : "0");
  } catch {
    // Ignore storage failures.
  }
}

export function reorderGroupIds(ids: string[], draggedId: string, targetId: string): string[] {
  if (draggedId === targetId) return ids;
  const fromIndex = ids.indexOf(draggedId);
  const toIndex = ids.indexOf(targetId);
  if (fromIndex < 0 || toIndex < 0) return ids;
  const next = [...ids];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) return ids;
  next.splice(toIndex, 0, moved);
  return next;
}

export function buildGroupedProjectSections(
  projects: Project[],
  groups: ProjectGroup[],
  ungroupedCollapsed = false
): GroupedProjectSection[] {
  const orderedGroups = [...groups].sort(
    (left, right) => left.sortOrder - right.sortOrder || left.createdAt - right.createdAt
  );
  const groupIds = new Set(orderedGroups.map((group) => group.id));
  const byGroup = new Map<string, Project[]>();
  const ungrouped: Project[] = [];

  for (const project of projects) {
    if (project.groupId && groupIds.has(project.groupId)) {
      const bucket = byGroup.get(project.groupId) ?? [];
      bucket.push(project);
      byGroup.set(project.groupId, bucket);
    } else {
      ungrouped.push(project);
    }
  }

  const sections: GroupedProjectSection[] = orderedGroups.map((group) => ({
    id: group.id,
    name: group.name,
    color: group.color || "#6366f1",
    icon: group.icon ?? null,
    collapsed: Boolean(group.collapsed),
    isUngrouped: false,
    group,
    projects: byGroup.get(group.id) ?? []
  }));

  if (ungrouped.length > 0 || sections.length === 0) {
    sections.push({
      id: UNGROUPED_SECTION_ID,
      name: "未分组",
      color: "#94a3b8",
      icon: null,
      collapsed: ungroupedCollapsed,
      isUngrouped: true,
      group: null,
      projects: ungrouped
    });
  }

  return sections;
}
