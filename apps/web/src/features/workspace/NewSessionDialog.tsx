import { CLIENTS, clientName, clientType, type ClientType } from "@codex-omni/protocol";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Folder, MessageSquarePlus, Search } from "lucide-react";
import { ClientIcon } from "@/components/ClientIcon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { listHistoricalSessions, sortSessionsByLatest } from "@/lib/session-title";
import type { Project, Provider, Session } from "@/types";
import { projectSessionsQuery } from "./project-sessions";

const formatSessionTime = (timestamp: number) => {
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.max(1, Math.floor(diff / 60_000))}分钟前`;
  if (diff < 86_400_000) return `${Math.max(1, Math.floor(diff / 3_600_000))}小时前`;
  return new Date(timestamp).toLocaleDateString();
};

export function defaultProviderIdForClient(providers: Provider[], client: ClientType): string {
  const compatible = providers.filter((entry) => clientType(entry.kind) === client);
  return compatible.find((entry) => entry.isDefault)?.id ?? compatible[0]?.id ?? "";
}

export type NewSessionSelection = {
  projectId: string | null;
  source: Session | null;
  client: ClientType;
  providerId: string | undefined;
};

export function NewSessionDialog({
  open,
  projects,
  initialProjectId,
  defaultProjectPath,
  initialClient = "codex",
  onOpenChange,
  providers = [],
  providerNames,
  busy,
  onConfirm
}: {
  open: boolean;
  projects: Pick<Project, "id" | "name" | "displayPath" | "isDefault">[];
  initialProjectId: string;
  defaultProjectPath?: string | undefined;
  initialClient?: ClientType;
  onOpenChange: (open: boolean) => void;
  providers?: Provider[];
  providerNames: Map<string, string>;
  busy: boolean;
  onConfirm: (selection: NewSessionSelection) => void;
}) {
  const [selectedProjectId, setSelectedProjectId] = useState(initialProjectId);
  const defaultProject = projects.find((entry) => entry.isDefault) ?? {
    id: null,
    name: "默认项目",
    displayPath: defaultProjectPath ?? "首次使用时自动创建工作目录"
  };
  const project = projects.find((entry) => entry.id === selectedProjectId) ?? defaultProject;
  const sessions = useQuery({
    ...projectSessionsQuery(project.id ?? ""),
    enabled: open && Boolean(project.id)
  });
  const [client, setClient] = useState<ClientType>(initialClient);
  const [selectedProviderId, setSelectedProviderId] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const compatibleProviders = useMemo(
    () => providers.filter((entry) => clientType(entry.kind) === client),
    [providers, client]
  );
  const history = useMemo(
    () =>
      sortSessionsByLatest(listHistoricalSessions(sessions.data ?? [])).filter(
        (session) => session.projectId === project.id && clientType(session.clientType) === client
      ),
    [sessions.data, project.id, client]
  );
  const source = history.find((session) => session.id === selectedId) ?? null;
  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return history;
    return history.filter((session) => {
      const provider = session.providerId ? (providerNames.get(session.providerId) ?? "") : "";
      return `${session.title} ${provider}`.toLowerCase().includes(keyword);
    });
  }, [history, providerNames, query]);

  useEffect(() => {
    if (!open) return;
    setSelectedProjectId(initialProjectId);
    setClient(initialClient);
    setSelectedProviderId("");
    setSelectedId(null);
    setQuery("");
  }, [open, initialProjectId, initialClient]);

  const effectiveProviderId = compatibleProviders.some((entry) => entry.id === selectedProviderId)
    ? selectedProviderId
    : defaultProviderIdForClient(providers, client);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl border-border/80 max-sm:gap-2">
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3 sm:pr-6">
          <DialogTitle className="studio-display flex shrink-0 items-center gap-2 text-base font-semibold">
            <MessageSquarePlus className="size-4" />
            新建对话
          </DialogTitle>
          <Select
            value={project.id ?? "default"}
            disabled={busy}
            onValueChange={(id) => {
              setSelectedProjectId(id);
              setSelectedId(null);
              setQuery("");
            }}
          >
            <SelectTrigger
              aria-label="新建对话项目"
              title={project.displayPath}
              className="w-full min-w-0 gap-2 rounded-xl text-muted-foreground hover:bg-muted/60 max-sm:data-[size=default]:h-auto sm:flex-1"
            >
              <Folder className="size-3.5" />
              <span className="text-xs">项目</span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left sm:flex-row sm:items-center sm:gap-2">
                <span
                  className="truncate font-medium text-foreground sm:max-w-[55%] sm:shrink-0"
                  title={project.name}
                >
                  {project.name}
                </span>
                <span
                  className="text-xs max-sm:line-clamp-2 max-sm:wrap-anywhere max-sm:whitespace-normal sm:truncate"
                  title={project.displayPath}
                >
                  {project.displayPath}
                </span>
              </span>
            </SelectTrigger>
            <SelectContent className="w-(--radix-select-trigger-width)">
              {[defaultProject, ...projects.filter((entry) => !entry.isDefault)].map((entry) => (
                <SelectItem
                  key={entry.id ?? "default"}
                  value={entry.id ?? "default"}
                  textValue={entry.name}
                  className="*:[span]:last:min-w-0"
                >
                  <span className="min-w-0" title={entry.displayPath}>
                    <span className="block truncate font-medium">{entry.name}</span>
                    <span className="line-clamp-2 text-xs wrap-anywhere whitespace-normal text-muted-foreground">
                      {entry.displayPath}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogDescription className="text-xs">
          可从空白开始，或续接所选项目中同一客户端的历史对话。
        </DialogDescription>
        <div className="mt-2 grid grid-cols-2 gap-2" aria-label="对话客户端">
          {CLIENTS.map((entry) => (
            <button
              type="button"
              key={entry.id}
              aria-pressed={client === entry.id}
              className={`rounded-xl border p-3 text-left transition-colors ${
                client === entry.id
                  ? "border-foreground bg-foreground/[0.04]"
                  : "border-border/80 hover:bg-muted/60"
              }`}
              onClick={() => {
                setClient(entry.id);
                setSelectedProviderId("");
                setSelectedId(null);
              }}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <ClientIcon client={entry.id} />
                {entry.name}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {entry.id === "claude-code" ? "原生计划、提问与子智能体" : "Codex 工作流与目标管理"}
              </span>
            </button>
          ))}
        </div>
        {compatibleProviders.length > 0 ? (
          <div className="mt-3">
            <label className="field-label mb-1.5 block">供应商</label>
            <Select value={effectiveProviderId} onValueChange={setSelectedProviderId}>
              <SelectTrigger aria-label="新建对话供应商" className="h-9 w-full rounded-xl">
                <SelectValue placeholder="选择供应商" />
              </SelectTrigger>
              <SelectContent>
                {compatibleProviders.map((provider) => (
                  <SelectItem key={provider.id} value={provider.id}>
                    <span className="truncate">
                      {provider.name}
                      {provider.isDefault ? "（默认）" : ""}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div className="relative mt-3">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            className="h-9 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm outline-none transition focus:border-foreground/35"
            placeholder="搜索历史对话"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="mt-2.5 min-h-16 max-h-[min(44dvh,19rem)] space-y-2 overflow-y-auto pr-1">
          <button
            type="button"
            aria-pressed={!source}
            onClick={() => setSelectedId(null)}
            className={`flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition ${
              !source
                ? "border-foreground bg-foreground/[0.04]"
                : "border-border/80 bg-card hover:bg-muted/60"
            }`}
          >
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-border/70 bg-background text-foreground">
              <ClientIcon client={client} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium">全新对话</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                不带入任何历史上下文
              </span>
            </span>
          </button>
          {filtered.map((session) => (
            <button
              key={session.id}
              type="button"
              aria-pressed={selectedId === session.id}
              onClick={() => setSelectedId(session.id)}
              className={`flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition ${
                selectedId === session.id
                  ? "border-foreground bg-foreground/[0.04]"
                  : "border-border/80 bg-card hover:bg-muted/60"
              }`}
            >
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-border/70 bg-background text-foreground">
                <ClientIcon client={session.clientType} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{session.title}</span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  {[
                    clientName(session.clientType),
                    session.providerId ? providerNames.get(session.providerId) : null,
                    formatSessionTime(session.updatedAt)
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </button>
          ))}
          {sessions.isLoading ? (
            <div role="status" className="py-5 text-center text-sm text-muted-foreground">
              正在加载历史对话…
            </div>
          ) : sessions.isError ? (
            <div role="alert" className="py-5 text-center text-sm text-muted-foreground">
              历史对话加载失败
              <Button variant="link" onClick={() => void sessions.refetch()}>
                重试
              </Button>
            </div>
          ) : (
            !filtered.length && (
              <div className="rounded-xl border border-dashed border-border px-3 py-8 text-center text-sm text-muted-foreground">
                {query.trim() ? "没有匹配的历史对话" : "暂无历史对话"}
              </div>
            )
          )}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <Button
            variant="outline"
            className="h-9 rounded-full"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            取消
          </Button>
          <Button
            className="h-9 rounded-full"
            disabled={busy}
            onClick={() =>
              onConfirm({
                projectId: project.id,
                source,
                client,
                providerId: effectiveProviderId || undefined
              })
            }
          >
            {source ? "带入上下文并开始" : "开始全新对话"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
