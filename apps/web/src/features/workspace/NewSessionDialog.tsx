import { CLIENTS, clientName, clientType, type ClientType } from "@codex-omni/protocol";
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

export function NewSessionDialog({
  open,
  project,
  initialClient = "codex",
  onOpenChange,
  sessions,
  providers = [],
  providerNames,
  busy,
  onConfirm
}: {
  open: boolean;
  project: Pick<Project, "name" | "displayPath"> | undefined;
  initialClient?: ClientType;
  onOpenChange: (open: boolean) => void;
  sessions: Session[];
  providers?: Provider[];
  providerNames: Map<string, string>;
  busy: boolean;
  onConfirm: (sourceId: string | null, client: ClientType, providerId?: string) => void;
}) {
  const [client, setClient] = useState<ClientType>(initialClient);
  const [selectedProviderId, setSelectedProviderId] = useState<string>(() =>
    defaultProviderIdForClient(providers, initialClient)
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const compatibleProviders = useMemo(
    () => providers.filter((entry) => clientType(entry.kind) === client),
    [providers, client]
  );
  const history = useMemo(
    () =>
      sortSessionsByLatest(listHistoricalSessions(sessions)).filter(
        (session) => clientType(session.clientType) === client
      ),
    [sessions, client]
  );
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
    setClient(initialClient);
    setSelectedProviderId(defaultProviderIdForClient(providers, initialClient));
    setSelectedId(null);
    setQuery("");
  }, [open, initialClient, providers]);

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
          {project && (
            <div className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:gap-2 sm:border-l sm:pl-3">
              <span className="flex min-w-0 items-center gap-1.5 sm:max-w-[70%] sm:shrink-0">
                <Folder className="size-3.5 shrink-0" />
                <span className="shrink-0">当前项目</span>
                <span className="truncate text-sm font-medium text-foreground" title={project.name}>
                  {project.name}
                </span>
              </span>
              <span
                className="max-sm:line-clamp-2 max-sm:wrap-anywhere sm:truncate"
                title={project.displayPath}
              >
                {project.displayPath}
              </span>
            </div>
          )}
        </div>
        <DialogDescription className="text-xs">
          默认使用当前客户端的默认供应商；可从空白开始，或续接同客户端的历史对话。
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
                setSelectedProviderId(defaultProviderIdForClient(providers, entry.id));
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
            aria-pressed={selectedId === null}
            onClick={() => setSelectedId(null)}
            className={`flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition ${
              selectedId === null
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
          {!filtered.length && (
            <div className="rounded-xl border border-dashed border-border px-3 py-8 text-center text-sm text-muted-foreground">
              没有匹配的历史对话
            </div>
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
            onClick={() => onConfirm(selectedId, client, effectiveProviderId || undefined)}
          >
            {selectedId ? "带入上下文并开始" : "开始全新对话"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
