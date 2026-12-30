import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Project, Provider } from "@/types";
import type { WorkspaceSettings } from "./SettingsDialog";

export const projectsQuery = queryOptions({
  queryKey: ["projects"],
  queryFn: () => api<Project[]>("/api/projects")
});

export const providersQuery = queryOptions({
  queryKey: ["providers"],
  queryFn: () => api<Provider[]>("/api/providers")
});

export const settingsQuery = queryOptions({
  queryKey: ["settings"],
  queryFn: () => api<WorkspaceSettings>("/api/settings")
});
