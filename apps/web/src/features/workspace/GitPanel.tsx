import {useOmniKernel} from "@/kernel/PluginHostProvider";
import {ExtensionMenu} from "@/kernel/extensions";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  GitBranch,
  GitCommit,
  GitCompare,
  LoaderCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X
} from "lucide-react";
import { api as baseApi } from "@/lib/api";
import { copyTextToClipboard } from "@/lib/clipboard";
import { useRealtimeWs } from "@/lib/realtime-ws";
import { formatShanghaiCompactDateTime, formatShanghaiDateTime } from "@/lib/utils";
import type { OperationEvent, Project } from "@/types";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { commitDiffLabel, commitDiffPath } from "./git-diff";
import { GitDiffView } from "./LazyGitDiffView";
import { VirtualRows } from "./VirtualRows";

type GitFile = {
  path: string;
  indexStatus: string;
  worktreeStatus: string;
  staged: boolean;
  unstaged: boolean;
  untracked?: boolean;
  conflict?: boolean;
};
type GitStatus = {
  isRepository: boolean;
  branch?: string;
  ahead?: number;
  behind?: number;
  hasUpstream?: boolean;
  files: GitFile[];
};
type GitBranchInfo = { name: string; current: boolean; remote: boolean };
type GitCommitSummary = {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  subject: string;
};
type GitCommitDetail = GitCommitSummary & {
  body: string;
  parents: string[];
  files: Array<{ status: string; path: string; previousPath?: string }>;
};
type GitTab = "changes" | "branches" | "history" | "timeline";

const MAX_HISTORY_DIFF_CACHE_ENTRIES = 12;
const MAX_HISTORY_DIFF_CACHE_CHARS = 4_000_000;
const HISTORY_PAGE_SIZE = 100;

function cacheDiff(cache: Record<string, string>, key: string, diff: string) {
  const entries = Object.entries(cache).filter(([entryKey]) => entryKey !== key);
  entries.push([key, diff]);
  let total = 0;
  const kept: Array<[string, string]> = [];
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]!;
    if (kept.length >= MAX_HISTORY_DIFF_CACHE_ENTRIES) break;
    if (kept.length > 0 && total + entry[1].length > MAX_HISTORY_DIFF_CACHE_CHARS) break;
    kept.push(entry);
    total += entry[1].length;
  }
  kept.reverse();
  return Object.fromEntries(kept);
}

function GitSection({
  title,
  action,
  onAction,
  children
}: {
  title: string;
  action?: string | undefined;
  onAction?: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="flex items-center justify-between border-b border-border bg-muted/60 px-3 py-2">
        <span className="text-[11px] font-semibold text-muted-foreground">{title}</span>
        {action && (
          <button className="text-[11px] text-primary hover:text-foreground" onClick={onAction}>
            {action}
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

export function GitPanel({
  project,
  onOpenFile,
  focusCommit,
  onChangeCount
}: {
  project: Project;
  onOpenFile?: ((path: string, line: number | null) => void) | undefined;
  focusCommit?: { hash: string; nonce: number } | null | undefined;
  onChangeCount?: ((count: number) => void) | undefined;
}) {
  const [repositories, setRepositories] = useState<
    Array<{ path: string; relativePath: string; name: string }>
  >([]);
  const [repository, setRepository] = useState("");
  const [repositoryProject, setRepositoryProject] = useState("");
  const [scanTruncated, setScanTruncated] = useState(false);
  const { addMessageListener, updateProjectRepository, getGitStatusSummary } = useRealtimeWs();
  const lastWsSignatureRef = useRef(getGitStatusSummary(project.id)?.signature ?? "");
  const lastManualRefreshAtRef = useRef(0);
  const projectScope = `${project.id}:${project.realPath}`;
  const projectScopeRef = useRef(projectScope);
  projectScopeRef.current = projectScope;
  const repositoryRef = useRef(repository);
  repositoryRef.current = repository;
  const api = async <T,>(url: string, init?: RequestInit): Promise<T> => {
    if (url.includes(`/projects/${project.id}/git/`)) {
      url += `${url.includes("?") ? "&" : "?"}repository=${encodeURIComponent(repository)}`;
    }
    const result = await baseApi<T>(url, init);
    if (projectScopeRef.current !== projectScope || repositoryRef.current !== repository)
      throw new Error("Git 仓库已切换");
    return result;
  };
  const openRepositoryFile = (filePath: string, line: number | null) => {
    const prefix = repositories.find((item) => item.path === repository)?.relativePath;
    const parts: string[] = [];
    for (const part of `${prefix ?? "."}/${filePath}`.split("/")) {
      if (!part || part === ".") continue;
      if (part === ".." && parts.length && parts.at(-1) !== "..") parts.pop();
      else parts.push(part);
    }
    if (parts[0] === "..") {
      toast.error("该文件位于项目目录之外，请打开它所属的项目后编辑");
      return;
    }
    onOpenFile?.(parts.join("/"), line);
  };
  const discover = async () => {
    setLoading(true);
    try {
      const result = await baseApi<{ repositories: typeof repositories; truncated: boolean }>(
        `/api/projects/${project.id}/git/repositories`
      );
      if (projectScopeRef.current !== projectScope) return;
      setRepositories(result.repositories);
      setScanTruncated(result.truncated);
      const saved = localStorage.getItem(`git-repository:${project.id}`);
      const selected =
        result.repositories.find((item) => item.path === repositoryRef.current) ??
        result.repositories.find((item) => item.path === saved) ??
        result.repositories[0];
      setRepository(selected?.path ?? "");
      setRepositoryProject(project.id);
      if (!selected) {
        setStatus({ isRepository: false, files: [] });
        setLoading(false);
      } else if (selected.path === repositoryRef.current) {
        await refresh();
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setLoading(false);
    }
  };
  const [tab, setTab] = useState<GitTab>("changes");
  const [operations, setOperations] = useState<OperationEvent[]>([]);
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, string>>({});
  const kernel=useOmniKernel();
  const [message, setMessage] = useState("");
  const [suggesting, setSuggesting] = useState<"commit" | "summary" | "release" | null>(null);
  const [error, setError] = useState("");
  const [branches, setBranches] = useState<GitBranchInfo[]>([]);
  const [newBranch, setNewBranch] = useState("");
  const [commits, setCommits] = useState<GitCommitSummary[]>([]);
  const [historyScope, setHistoryScope] = useState<"branch" | "all">("branch");
  const [historyQueryInput, setHistoryQueryInput] = useState("");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoadFailed, setHistoryLoadFailed] = useState(false);
  const historyRequest = useRef(0);
  const historyScopeRef = useRef(historyScope);
  historyScopeRef.current = historyScope;
  const historyQueryRef = useRef(historyQuery);
  historyQueryRef.current = historyQuery;
  const historyLoadingRef = useRef(false);
  const historyCommitsRef = useRef<HTMLDivElement | null>(null);
  const historySentinelRef = useRef<HTMLDivElement | null>(null);
  const [detail, setDetail] = useState<GitCommitDetail | null>(null);
  const [historyFile, setHistoryFile] = useState<string | null>(null);
  const [historyDiff, setHistoryDiff] = useState("");
  const [historyDiffs, setHistoryDiffs] = useState<Record<string, string>>({});
  const [mobileHistoryPane, setMobileHistoryPane] = useState<"list" | "detail">("list");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyResetTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
    };
  }, []);

  const copyField = async (key: string, text: string, label: string) => {
    const copied = await copyTextToClipboard(text);
    if (!copied) {
      toast.error(`复制${label}失败，请手动复制`);
      return;
    }
    setCopiedKey(key);
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
    copyResetTimer.current = window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1500);
    toast.success(`已复制${label}`);
  };

  const refresh = async () => {
    lastManualRefreshAtRef.current = Date.now();
    setLoading(true);
    setError("");
    try {
      const next = await api<GitStatus>(`/api/projects/${project.id}/git/status`);
      setStatus(next);
      setExpanded({});
      setOperations(await api<OperationEvent[]>(`/api/projects/${project.id}/operations`));
    } catch (reason) {
      if (projectScopeRef.current === projectScope && repositoryRef.current === repository)
        setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (projectScopeRef.current === projectScope && repositoryRef.current === repository)
        setLoading(false);
    }
  };
  const refreshQuietRef = useRef<() => Promise<void>>(async () => {});
  refreshQuietRef.current = async () => {
    if (repositoryProject !== project.id || !repository) return;
    try {
      const [next, nextOperations] = await Promise.all([
        api<GitStatus>(`/api/projects/${project.id}/git/status`),
        api<OperationEvent[]>(`/api/projects/${project.id}/operations`)
      ]);
      setStatus(next);
      setOperations(nextOperations);
      const validPaths = new Set(next.files.map((file) => file.path));
      setExpanded((current) => {
        const entries = Object.entries(current);
        if (!entries.length) return current;
        const kept = entries.filter(([key]) => {
          const split = key.indexOf(":");
          const filePath = split >= 0 ? key.slice(split + 1) : key;
          return validPaths.has(filePath);
        });
        return kept.length === entries.length ? current : Object.fromEntries(kept);
      });
    } catch {
      // Quiet background refresh ignores transient errors (e.g. repo switch mid-flight).
    }
  };
  const loadBranches = async () => {
    try {
      const result = await api<{ branches: GitBranchInfo[] }>(
        `/api/projects/${project.id}/git/branches`
      );
      setBranches(result.branches);
    } catch (reason) {
      if (projectScopeRef.current === projectScope && repositoryRef.current === repository)
        setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  const loadHistory = async (options?: {
    skip?: number;
    scope?: "branch" | "all";
    query?: string;
  }) => {
    const scope = options?.scope ?? historyScopeRef.current;
    const query = (options?.query ?? historyQueryRef.current).trim();
    const skip = options?.skip ?? 0;
    const requestId = ++historyRequest.current;
    historyLoadingRef.current = true;
    setHistoryLoading(true);
    setHistoryLoadFailed(false);
    try {
      const params = new URLSearchParams({
        limit: String(HISTORY_PAGE_SIZE),
        skip: String(skip)
      });
      if (scope === "all") params.set("all", "1");
      if (query) params.set("q", query);
      const result = await api<{ commits: GitCommitSummary[]; hasMore: boolean }>(
        `/api/projects/${project.id}/git/log?${params.toString()}`
      );
      if (historyRequest.current !== requestId) return;
      setHistoryHasMore(result.hasMore);
      setCommits((current) => {
        if (skip === 0) return result.commits;
        const seen = new Set(current.map((item) => item.hash));
        return [...current, ...result.commits.filter((item) => !seen.has(item.hash))];
      });
    } catch (reason) {
      if (historyRequest.current !== requestId) return;
      setHistoryLoadFailed(true);
      if (projectScopeRef.current === projectScope && repositoryRef.current === repository)
        setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (historyRequest.current === requestId) {
        historyLoadingRef.current = false;
        setHistoryLoading(false);
      }
    }
  };
  const loadOperations = async () => {
    try {
      setOperations(await api<OperationEvent[]>(`/api/projects/${project.id}/operations`));
    } catch (reason) {
      if (projectScopeRef.current === projectScope && repositoryRef.current === repository)
        setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  const openCommitFile = async (
    hash: string,
    file: { path: string; previousPath?: string },
    cache: Record<string, string> = historyDiffs
  ) => {
    const filePath = commitDiffPath(file.path);
    const key = `${hash}:${filePath}`;
    setHistoryFile(filePath);
    if (cache[key] !== undefined) {
      setHistoryDiff(cache[key] ?? "");
      return cache;
    }
    setWorking(`history:${key}`);
    try {
      const result = await api<{ diff: string }>(
        `/api/projects/${project.id}/git/diff?path=${encodeURIComponent(filePath)}&commit=${encodeURIComponent(hash)}`
      );
      const nextDiff = result.diff || "暂无文本差异";
      const nextCache = cacheDiff(cache, key, nextDiff);
      setHistoryDiffs(nextCache);
      setHistoryDiff(nextDiff);
      return nextCache;
    } catch (reason) {
      if (projectScopeRef.current === projectScope && repositoryRef.current === repository)
        setError(reason instanceof Error ? reason.message : String(reason));
      return cache;
    } finally {
      setWorking(null);
    }
  };
  const openCommit = async (hash: string) => {
    setWorking(`commit:${hash}`);
    setError("");
    try {
      const next = await api<GitCommitDetail>(`/api/projects/${project.id}/git/commit/${hash}`);
      setDetail(next);
      setMobileHistoryPane("detail");
      setHistoryDiffs({});
      setHistoryDiff("");
      const first = next.files[0];
      if (first) {
        await openCommitFile(next.hash, first, {});
      } else {
        setHistoryFile(null);
      }
    } catch (reason) {
      if (projectScopeRef.current === projectScope && repositoryRef.current === repository)
        setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking(null);
    }
  };
  useEffect(() => {
    setRepositoryProject("");
    setStatus(null);
    void discover();
  }, [project.id, project.realPath]);
  useEffect(() => {
    if (repositoryProject !== project.id || !repository) return;
    localStorage.setItem(`git-repository:${project.id}`, repository);
    updateProjectRepository(project.id, repository);
    const cached = getGitStatusSummary(project.id);
    lastWsSignatureRef.current = cached?.repository === repository ? cached.signature : "";
    historyRequest.current += 1;
    historyLoadingRef.current = false;
    setHistoryLoading(false);
    setHistoryLoadFailed(false);
    setStatus(null);
    setExpanded({});
    setMessage("");
    setBranches([]);
    setNewBranch("");
    setHistoryQueryInput("");
    setHistoryQuery("");
    setHistoryHasMore(false);
    setCommits([]);
    setDetail(null);
    setHistoryFile(null);
    setHistoryDiff("");
    setHistoryDiffs({});
    void refresh();
  }, [project.id, repositoryProject, repository]);
  useEffect(() => {
    const trimmed = historyQueryInput.trim();
    if (trimmed === historyQuery) return;
    const timer = window.setTimeout(() => {
      setHistoryQuery(trimmed);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [historyQueryInput, historyQuery]);
  useEffect(() => {
    if (repositoryProject !== project.id || !repository) return;
    if (tab === "branches") void loadBranches();
    if (tab === "history") void loadHistory({ skip: 0, scope: historyScope, query: historyQuery });
    if (tab === "timeline") void loadOperations();
  }, [project.id, project.realPath, repositoryProject, repository, tab, historyScope, historyQuery]);
  useEffect(() => {
    if (tab !== "history" || !historyHasMore || historyLoading || historyLoadFailed) return;
    const sentinel = historySentinelRef.current;
    const root = historyCommitsRef.current;
    if (!sentinel || !root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !historyLoadingRef.current) {
          void loadHistory({ skip: commits.length });
        }
      },
      { root, rootMargin: "120px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [tab, historyHasMore, historyLoading, historyLoadFailed, commits.length]);
  const focusedCommit = useRef<number | null>(null);
  useEffect(() => {
    if (!focusCommit || focusedCommit.current === focusCommit.nonce) return;
    focusedCommit.current = focusCommit.nonce;
    setHistoryQueryInput("");
    setHistoryQuery("");
    setTab("history");
    void loadHistory({ skip: 0, query: "" }).then(() => openCommit(focusCommit.hash));
  }, [focusCommit]);

  useEffect(() => {
    return addMessageListener((event) => {
      if (event.type !== "git.status.changed") return;
      const summary = event.payload as
        | { projectId?: string; repository?: string; signature?: string }
        | undefined;
      const eventProjectId =
        typeof event.projectId === "string" && event.projectId
          ? event.projectId
          : (summary?.projectId ?? "");
      if (eventProjectId !== project.id) return;
      if (
        repositoryRef.current &&
        summary?.repository &&
        summary.repository !== repositoryRef.current
      ) {
        return;
      }
      const signature = summary?.signature ?? "";
      if (!signature || signature === lastWsSignatureRef.current) return;
      const isInitialForRepo = !lastWsSignatureRef.current;
      lastWsSignatureRef.current = signature;
      if (isInitialForRepo && Date.now() - lastManualRefreshAtRef.current < 1500) return;
      void refreshQuietRef.current();
    });
  }, [addMessageListener, project.id]);

  const staged = useMemo(() => status?.files.filter((file) => file.staged) ?? [], [status]);
  const unstaged = useMemo(
    () => status?.files.filter((file) => file.unstaged && !file.conflict) ?? [],
    [status]
  );
  const conflicts = useMemo(() => status?.files.filter((file) => file.conflict) ?? [], [status]);
  useEffect(() => {
    onChangeCount?.(status?.files.length ?? 0);
  }, [onChangeCount, status?.files.length]);

  const updateFiles = async (action: "stage" | "unstage" | "discard", paths: string[]) => {
    if (!paths.length) return;
    if (
      action === "discard" &&
      !window.confirm(`丢弃 ${paths.length} 个文件的本地修改？此操作不可恢复。`)
    ) {
      return;
    }
    setWorking(`${action}:all`);
    setError("");
    try {
      await api(`/api/projects/${project.id}/git/${action}`, {
        method: "POST",
        body: JSON.stringify({ paths })
      });
      await refresh();
    } catch (reason) {
      if (projectScopeRef.current === projectScope && repositoryRef.current === repository)
        setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking(null);
    }
  };
  const loadDiff = async (file: GitFile, kind: "staged" | "unstaged") => {
    const key = `${kind}:${file.path}`;
    if (expanded[key] !== undefined) {
      setExpanded((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      return;
    }
    setWorking(`diff:${key}`);
    try {
      const result = await api<{ diff: string }>(
        `/api/projects/${project.id}/git/diff?path=${encodeURIComponent(file.path)}&staged=${
          kind === "staged" ? "true" : "false"
        }`
      );
      setExpanded((current) => cacheDiff(current, key, result.diff || "暂无文本差异"));
    } catch (reason) {
      if (projectScopeRef.current === projectScope && repositoryRef.current === repository)
        setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking(null);
    }
  };
  const applyHunk = async (
    file: GitFile,
    kind: "staged" | "unstaged",
    hunkIndex: number,
    action: "stage" | "unstage" | "discard"
  ) => {
    if (action === "discard" && !window.confirm("丢弃这个 hunk 的修改？")) return;
    setWorking(`hunk:${file.path}:${hunkIndex}`);
    setError("");
    try {
      await api(`/api/projects/${project.id}/git/hunk`, {
        method: "POST",
        body: JSON.stringify({
          path: file.path,
          staged: kind === "staged",
          hunkIndex,
          action
        })
      });
      await refresh();
    } catch (reason) {
      if (projectScopeRef.current === projectScope && repositoryRef.current === repository)
        setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking(null);
    }
  };
  const commit = async () => {
    if (!message.trim() || staged.length === 0) return;
    if (
      !window.confirm(
        `提交以下 ${staged.length} 个文件？\n\n${staged.map((file) => file.path).join("\n")}`
      )
    )
      return;
    setWorking("commit");
    setError("");
    try {
      const submit=({message}:{message:string})=>api<{ ok: boolean; output: string; hash: string }>(
        `/api/projects/${project.id}/git/commit`,
        { method: "POST", body: JSON.stringify({ message }) }
      );
      const result=await (kernel?kernel.hooks.runAround("git:commit",{projectId:project.id,message},submit):submit({message}));
      setMessage("");
      await refresh();
      toast.success(`提交完成 · ${result.hash}`, { description: result.output });
    } catch (reason) {
      if (projectScopeRef.current === projectScope && repositoryRef.current === repository)
        setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking(null);
    }
  };
  const remote = async (action: "fetch" | "pull" | "push") => {
    setWorking(action);
    setError("");
    try {
      const result = await api<{ output: string }>(`/api/projects/${project.id}/git/remote`, {
        method: "POST",
        body: JSON.stringify({ action })
      });
      await refresh();
      toast.success(action, { description: result.output || "完成" });
    } catch (reason) {
      if (projectScopeRef.current === projectScope && repositoryRef.current === repository)
        setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking(null);
    }
  };

  if (loading && !status)
    return (
      <div className="flex items-center gap-2 px-4 py-8 text-xs text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" /> 正在读取 Git 状态
      </div>
    );
  if (error && !status)
    return <p className="m-3 rounded-lg bg-red-50 p-3 text-xs text-red-600">{error}</p>;
  if (!status?.isRepository)
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center text-muted-foreground">
        <GitCompare className="mb-3 size-10 text-muted-foreground" />
        <b className="text-sm text-foreground">项目中未发现 Git 仓库</b>
        <p className="mt-1 text-xs">支持自动识别项目根目录及子目录中的 Git 仓库。</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => void discover()}>
          重新扫描
        </Button>
      </div>
    );

  const renderDiff = (file: GitFile, kind: "staged" | "unstaged", diff: string) => (
    <GitDiffView
      diff={diff}
      path={file.path}
      hunkKind={kind}
      onOpenFile={openRepositoryFile}
      onHunkAction={(hunkIndex, action) => void applyHunk(file, kind, hunkIndex, action)}
    />
  );

  const renderFile = (file: GitFile, kind: "staged" | "unstaged") => {
    const diffKey = `${kind}:${file.path}`;
    const statusCode = kind === "staged" ? file.indexStatus : file.worktreeStatus;
    const badge = statusCode === "?" ? "U" : statusCode;
    const isDiffLoading = working === `diff:${diffKey}`;
    return (
      <div key={`${kind}:${file.path}`} className="git-file-group">
        <div className="git-file-row">
          <button
            className="grid size-6 shrink-0 place-items-center text-muted-foreground"
            onClick={() => void loadDiff(file, kind)}
            title="查看差异"
          >
            {isDiffLoading ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : expanded[diffKey] !== undefined ? (
              <ChevronDown className="size-3.5" />
            ) : (
              <ChevronRight className="size-3.5" />
            )}
          </button>
          <ExtensionMenu id="git/file/context" context={{projectId:project.id,path:file.path,staged:kind==="staged"}}/>
          <span className={`git-status-badge git-status-${badge.toLowerCase()}`}>{badge}</span>
          <button
            className="min-w-0 flex-1 truncate text-left text-xs text-foreground hover:text-primary"
            onClick={() => void loadDiff(file, kind)}
            title={file.path}
          >
            {file.path}
          </button>
          <button
            className="panel-icon-button !size-7"
            onClick={() => openRepositoryFile(file.path, 1)}
            title="在编辑器打开"
          >
            <FileCode2 className="size-3.5" />
          </button>
          {kind === "unstaged" && (
            <button
              className="panel-icon-button !size-7"
              onClick={() => void updateFiles("discard", [file.path])}
              disabled={working !== null}
              title="丢弃修改"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
          <button
            className="panel-icon-button !size-7"
            onClick={() => void updateFiles(kind === "staged" ? "unstage" : "stage", [file.path])}
            disabled={working !== null}
            title={kind === "staged" ? "取消暂存" : "暂存"}
          >
            {kind === "staged" ? (
              <RotateCcw className="size-3.5" />
            ) : (
              <Check className="size-3.5" />
            )}
          </button>
        </div>
        {expanded[diffKey] !== undefined && renderDiff(file, kind, expanded[diffKey] ?? "")}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <Select
          value={repository}
          onValueChange={setRepository}
          disabled={working !== null || loading || historyLoading || suggesting !== null}
        >
          <SelectTrigger className="min-w-0 flex-1" aria-label="当前 Git 仓库">
            <SelectValue placeholder="选择 Git 仓库" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {repositories.map((item) => (
                <SelectItem key={item.path} value={item.path}>
                  {item.relativePath === "." ? `${item.name}（项目根目录）` : item.relativePath}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          disabled={working !== null || loading}
          onClick={() => void discover()}
          title="重新扫描 Git 仓库"
        >
          <RefreshCw data-icon="inline-start" />
        </Button>
      </div>
      {scanTruncated && (
        <p className="px-3 py-1 text-xs text-muted-foreground">
          目录数量超过扫描上限，部分仓库可能未列出。
        </p>
      )}
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3 sm:px-5">
        <GitBranch className="size-4 text-violet-500" />
        <span className="truncate text-xs font-semibold text-foreground">{status.branch}</span>
        {status.hasUpstream && (
          <span className="text-[11px] text-muted-foreground">
            ↑{status.ahead ?? 0} ↓{status.behind ?? 0}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <button
            className="panel-icon-button !size-7"
            title="fetch"
            onClick={() => void remote("fetch")}
          >
            <Download className="size-3.5" />
          </button>
          <button
            className="panel-icon-button !size-7"
            title="pull"
            onClick={() => void remote("pull")}
          >
            <ArrowDownToLine className="size-3.5" />
          </button>
          <button
            className="panel-icon-button !size-7"
            title="push"
            onClick={() => void remote("push")}
          >
            <ArrowUpFromLine className="size-3.5" />
          </button>
          <button
            className="panel-icon-button !size-7"
            onClick={() => void refresh()}
            title="刷新 Git 状态"
          >
            <RefreshCw className={`size-3.5 ${loading || working ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>
      <div className="flex shrink-0 border-b border-border px-2 py-1.5">
        <Tabs value={tab} onValueChange={(value) => setTab(value as GitTab)}>
          <TabsList>
            <TabsTrigger value="changes" className="px-2.5 text-xs">
              变更
            </TabsTrigger>
            <TabsTrigger value="branches" className="px-2.5 text-xs">
              分支
            </TabsTrigger>
            <TabsTrigger value="history" className="px-2.5 text-xs">
              历史
            </TabsTrigger>
            <TabsTrigger value="timeline" className="px-2.5 text-xs">
              时间线
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {error && (
        <p className="mx-3 mt-2 rounded-lg bg-destructive/10 p-2 text-xs text-destructive">
          {error}
        </p>
      )}
      {tab === "changes" && (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {conflicts.length > 0 && (
              <GitSection title={`冲突 · ${conflicts.length}`}>
                {conflicts.map((file) => (
                  <div key={file.path} className="git-file-row">
                    <span className="git-status-badge git-status-u">C</span>
                    <span className="min-w-0 flex-1 truncate text-xs">{file.path}</span>
                    <button
                      className="text-[11px] text-primary"
                      onClick={() => openRepositoryFile(file.path, 1)}
                    >
                      打开
                    </button>
                    <button
                      className="text-[11px] text-primary"
                      onClick={() =>
                        void api(`/api/projects/${project.id}/git/conflict`, {
                          method: "POST",
                          body: JSON.stringify({ path: file.path, strategy: "ours" })
                        }).then(() => refresh())
                      }
                    >
                      用我们的
                    </button>
                    <button
                      className="text-[11px] text-primary"
                      onClick={() =>
                        void api(`/api/projects/${project.id}/git/conflict`, {
                          method: "POST",
                          body: JSON.stringify({ path: file.path, strategy: "theirs" })
                        }).then(() => refresh())
                      }
                    >
                      用他们的
                    </button>
                  </div>
                ))}
              </GitSection>
            )}
            <GitSection
              title={`已暂存 · ${staged.length}`}
              action={staged.length ? "全部取消暂存" : undefined}
              onAction={() =>
                void updateFiles(
                  "unstage",
                  staged.map((file) => file.path)
                )
              }
            >
              {staged.length ? (
                <VirtualRows
                  items={staged}
                  itemHeight={40}
                  height={Math.min(360, Math.max(160, staged.length * 40))}
                  disabled={staged.some((file) => expanded[`staged:${file.path}`] !== undefined)}
                  renderItem={(file) => renderFile(file, "staged")}
                />
              ) : (
                <p className="git-empty">暂无已暂存文件</p>
              )}
            </GitSection>
            <GitSection
              title={`工作区变更 · ${unstaged.length}`}
              action={unstaged.length ? "全部暂存" : undefined}
              onAction={() =>
                void updateFiles(
                  "stage",
                  unstaged.map((file) => file.path)
                )
              }
            >
              {unstaged.length ? (
                <VirtualRows
                  items={unstaged}
                  itemHeight={40}
                  height={Math.min(420, Math.max(160, unstaged.length * 40))}
                  disabled={unstaged.some(
                    (file) => expanded[`unstaged:${file.path}`] !== undefined
                  )}
                  renderItem={(file) => renderFile(file, "unstaged")}
                />
              ) : (
                <p className="git-empty">工作区干净</p>
              )}
            </GitSection>
          </div>
          <div className="border-t border-border bg-background/60 p-3 sm:px-5 sm:py-4">
            <textarea
              className="field min-h-14 resize-none"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="填写提交信息，或生成后继续编辑…"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(
                [
                  ["commit", "生成提交信息", staged.length === 0],
                  ["summary", "生成摘要", staged.length === 0],
                  ["release", "发布说明", false]
                ] as const
              ).map(([kind, label, disabled]) => (
                <Button
                  key={kind}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-[11px]"
                  disabled={disabled || working !== null || suggesting !== null}
                  onClick={() => {
                    setSuggesting(kind);
                    void api<{ message: string }>(
                      `/api/projects/${project.id}/git/suggest-message`,
                      {
                        method: "POST",
                        body: JSON.stringify({ kind })
                      }
                    )
                      .then((result) => setMessage(result.message))
                      .catch((reason) =>
                        setError(reason instanceof Error ? reason.message : String(reason))
                      )
                      .finally(() => setSuggesting(null));
                  }}
                >
                  {suggesting === kind ? (
                    <LoaderCircle className="size-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="size-3.5" />
                  )}
                  {label}
                </Button>
              ))}
            </div>
            <Button
              className="mt-2 h-9 w-full text-xs"
              size="sm"
              disabled={!message.trim() || staged.length === 0 || working !== null}
              onClick={() => void commit()}
            >
              {working === "commit" ? (
                <LoaderCircle className="size-3.5 animate-spin" />
              ) : (
                <GitCommit className="size-3.5" />
              )}
              提交 {staged.length ? `(${staged.length})` : ""}
            </Button>
          </div>
        </>
      )}
      {tab === "branches" && (
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <form
            className="mb-3 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!newBranch.trim()) return;
              void api(`/api/projects/${project.id}/git/branches`, {
                method: "POST",
                body: JSON.stringify({ name: newBranch.trim(), checkout: true })
              })
                .then(() => {
                  setNewBranch("");
                  return Promise.all([refresh(), loadBranches()]);
                })
                .catch((reason) =>
                  setError(reason instanceof Error ? reason.message : String(reason))
                );
            }}
          >
            <Input
              value={newBranch}
              onChange={(event) => setNewBranch(event.target.value)}
              placeholder="新分支名"
              className="h-8 text-xs"
            />
            <Button type="submit" size="sm" className="h-8">
              <Plus className="size-3.5" /> 创建
            </Button>
          </form>
          {branches.map((branch) => (
            <div key={branch.name} className="git-file-row">
              <span className="min-w-0 flex-1 truncate text-xs">
                {branch.current ? "* " : ""}
                {branch.name}
                {branch.remote ? " · remote" : ""}
              </span>
              {!branch.current && (
                <>
                  <button
                    className="text-[11px] text-primary"
                    onClick={() =>
                      void api(`/api/projects/${project.id}/git/checkout`, {
                        method: "POST",
                        body: JSON.stringify({ name: branch.name })
                      }).then(() => Promise.all([refresh(), loadBranches()]))
                    }
                  >
                    切换
                  </button>
                  {!branch.remote && (
                    <button
                      className="text-[11px] text-destructive"
                      onClick={() => {
                        if (!window.confirm(`删除分支 ${branch.name}？`)) return;
                        void api(
                          `/api/projects/${project.id}/git/branches?name=${encodeURIComponent(branch.name)}`,
                          { method: "DELETE" }
                        ).then(() => loadBranches());
                      }}
                    >
                      删除
                    </button>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {tab === "history" && (
        <div
          className={`git-history-layout ${detail && mobileHistoryPane === "detail" ? "is-detail" : ""}`}
        >
          <div
            ref={historyCommitsRef}
            className="git-history-commits"
            onScroll={(event) => {
              if (!historyHasMore || historyLoading || historyLoadingRef.current) return;
              const target = event.currentTarget;
              if (target.scrollHeight - target.scrollTop - target.clientHeight < 120) {
                void loadHistory({ skip: commits.length });
              }
            }}
          >
            <div className="sticky top-0 z-[1] border-b border-border bg-background px-2 py-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className={`h-7 rounded-lg px-2 text-[11px] ${historyScope === "branch" ? "bg-muted text-foreground" : "text-muted-foreground"}`}
                  onClick={() => setHistoryScope("branch")}
                >
                  当前分支
                </button>
                <button
                  type="button"
                  className={`h-7 rounded-lg px-2 text-[11px] ${historyScope === "all" ? "bg-muted text-foreground" : "text-muted-foreground"}`}
                  onClick={() => setHistoryScope("all")}
                >
                  所有分支
                </button>
                <span className="ml-auto flex items-center gap-1 text-[10px] text-muted-foreground">
                  {historyLoading && <LoaderCircle className="size-3 animate-spin" />}
                  {historyLoading ? "加载中" : `${commits.length}${historyHasMore ? "+" : ""} 条`}
                </span>
              </div>
              <div className="relative mt-1.5 flex items-center">
                <Search className="pointer-events-none absolute left-2 size-3.5 text-muted-foreground" />
                <input
                  type="text"
                  value={historyQueryInput}
                  onChange={(event) => setHistoryQueryInput(event.target.value)}
                  placeholder="搜索提交 ID、作者或说明…"
                  aria-label="搜索提交历史"
                  className="h-7 w-full min-w-0 rounded-lg border border-input bg-muted/35 pl-7 pr-7 text-base text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40 sm:text-xs"
                />
                {historyQueryInput ? (
                  <button
                    type="button"
                    className="absolute right-1 grid size-5 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="清空搜索"
                    title="清空搜索"
                    onClick={() => {
                      setHistoryQueryInput("");
                      setHistoryQuery("");
                    }}
                  >
                    <X className="size-3" />
                  </button>
                ) : null}
              </div>
            </div>
            {commits.map((commitItem) => {
              const commitShanghaiTime = formatShanghaiDateTime(commitItem.date);
              const commitCompactTime = formatShanghaiCompactDateTime(commitItem.date);
              const rowCopyKey = `commit-list:${commitItem.hash}`;
              return (
                <div
                  key={commitItem.hash}
                  className={`git-file-row group w-full ${detail?.hash === commitItem.hash ? "is-active" : ""}`}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 flex-col items-start gap-0.5 py-0.5 text-left"
                    onClick={() => void openCommit(commitItem.hash)}
                    title={`${commitItem.author} · ${commitShanghaiTime} (上海 UTC+8) · ${commitItem.hash}`}
                  >
                    <span className="flex w-full min-w-0 items-center gap-1.5">
                      <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">
                        {commitItem.shortHash}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs font-medium">
                        {commitItem.subject}
                      </span>
                    </span>
                    <span className="flex w-full min-w-0 items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
                      <span className="truncate">{commitItem.author}</span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0 tabular-nums">{commitCompactTime}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground opacity-85 transition-colors hover:bg-background hover:text-foreground sm:opacity-60 sm:group-hover:opacity-100"
                    aria-label={`复制提交 ${commitItem.shortHash} ID`}
                    title={`复制记录 ID (${commitItem.hash})`}
                    onClick={() => void copyField(rowCopyKey, commitItem.hash, "提交 ID")}
                  >
                    {copiedKey === rowCopyKey ? (
                      <Check className="size-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
            {historyHasMore ? (
              <div ref={historySentinelRef}>
                <button
                  type="button"
                  className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-[11px] text-primary hover:bg-muted disabled:opacity-60"
                  disabled={historyLoading}
                  onClick={() => void loadHistory({ skip: commits.length })}
                >
                  {historyLoading && <LoaderCircle className="size-3 animate-spin" />}
                  {historyLoading ? "正在加载更早的提交" : "加载更早的提交"}
                </button>
              </div>
            ) : commits.length > 0 ? (
              <p className="git-empty">已显示全部 {commits.length} 条提交</p>
            ) : historyLoading ? (
              <p className="git-empty">正在读取提交记录</p>
            ) : historyQuery ? (
              <p className="git-empty">没有匹配的提交记录</p>
            ) : (
              <p className="git-empty">暂无提交记录</p>
            )}
          </div>
          <div className="git-history-main">
            {detail ? (
              <>
                <div className="git-history-header shrink-0 border-b border-border p-3 text-xs">
                  <button
                    type="button"
                    className="mb-2 inline-flex items-center gap-1 text-[11px] text-primary md:hidden"
                    onClick={() => setMobileHistoryPane("list")}
                  >
                    <ChevronLeft className="size-3.5" />
                    提交列表
                  </button>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 text-[13px] font-semibold leading-snug">
                      {detail.subject}
                    </p>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                        onClick={() =>
                          void copyField(
                            `detail-msg:${detail.hash}`,
                            detail.body ? `${detail.subject}\n\n${detail.body}` : detail.subject,
                            "提交说明"
                          )
                        }
                        title="复制提交标题与正文"
                      >
                        {copiedKey === `detail-msg:${detail.hash}` ? (
                          <Check className="size-3 text-emerald-500" />
                        ) : (
                          <Copy className="size-3" />
                        )}
                        复制说明
                      </button>
                      <button
                        type="button"
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                        onClick={() => {
                          const shanghai = formatShanghaiDateTime(detail.date);
                          const summary = [
                            `commit ${detail.hash}`,
                            `Author: ${detail.author}`,
                            `Date: ${shanghai} (Asia/Shanghai)`,
                            "",
                            detail.subject,
                            ...(detail.body ? ["", detail.body] : [])
                          ].join("\n");
                          void copyField(`detail-full:${detail.hash}`, summary, "完整提交记录");
                        }}
                        title="复制完整记录摘要"
                      >
                        {copiedKey === `detail-full:${detail.hash}` ? (
                          <Check className="size-3 text-emerald-500" />
                        ) : (
                          <Copy className="size-3" />
                        )}
                        复制记录
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      className="inline-flex h-6 max-w-full items-center gap-1 rounded-md border border-border/80 bg-muted/45 px-2 font-mono text-[11px] text-foreground transition-colors hover:bg-muted"
                      title={`点击复制完整记录 ID：${detail.hash}`}
                      onClick={() =>
                        void copyField(`detail-hash:${detail.hash}`, detail.hash, "完整记录 ID")
                      }
                    >
                      <span className="text-muted-foreground">ID</span>
                      <span className="sm:hidden">{detail.shortHash}</span>
                      <span className="hidden truncate sm:inline">{detail.hash}</span>
                      {copiedKey === `detail-hash:${detail.hash}` ? (
                        <Check className="size-3 shrink-0 text-emerald-500" />
                      ) : (
                        <Copy className="size-3 shrink-0 text-muted-foreground" />
                      )}
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-6 items-center gap-1 rounded-md border border-border/80 bg-muted/45 px-2 font-mono text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      title={`点击复制短 ID：${detail.shortHash}`}
                      onClick={() =>
                        void copyField(
                          `detail-short:${detail.hash}`,
                          detail.shortHash,
                          "短提交 ID"
                        )
                      }
                    >
                      <span>{detail.shortHash}</span>
                      {copiedKey === `detail-short:${detail.hash}` ? (
                        <Check className="size-3 text-emerald-500" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-6 items-center gap-1 rounded-md border border-border/80 bg-muted/45 px-2 font-mono text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      title={`点击复制上海时间（原始 Git 时间：${detail.date}）`}
                      onClick={() =>
                        void copyField(
                          `detail-date:${detail.hash}`,
                          formatShanghaiDateTime(detail.date),
                          "提交时间"
                        )
                      }
                    >
                      <span>{formatShanghaiDateTime(detail.date)} (上海)</span>
                      {copiedKey === `detail-date:${detail.hash}` ? (
                        <Check className="size-3 text-emerald-500" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-6 items-center gap-1 rounded-md border border-border/80 bg-muted/45 px-2 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      title={`点击复制作者：${detail.author}`}
                      onClick={() =>
                        void copyField(`detail-author:${detail.hash}`, detail.author, "作者")
                      }
                    >
                      <span>{detail.author}</span>
                      {copiedKey === `detail-author:${detail.hash}` ? (
                        <Check className="size-3 text-emerald-500" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                    </button>
                  </div>
                  {detail.body ? (
                    <pre className="git-history-commit-body mt-2 whitespace-pre-wrap text-muted-foreground">
                      {detail.body}
                    </pre>
                  ) : null}
                  {detail.parents.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {detail.parents.map((parent) => (
                        <span
                          key={parent}
                          className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-1.5 py-0.5 text-[11px]"
                        >
                          <button
                            type="button"
                            className="font-mono text-primary hover:underline"
                            onClick={() => void openCommit(parent)}
                            title={`查看父提交 ${parent}`}
                          >
                            父提交 {parent.slice(0, 7)}
                          </button>
                          <button
                            type="button"
                            className="text-muted-foreground hover:text-foreground"
                            aria-label={`复制父提交 ${parent.slice(0, 7)} ID`}
                            title={`复制父提交 ID (${parent})`}
                            onClick={() =>
                              void copyField(`parent:${parent}`, parent, "父提交 ID")
                            }
                          >
                            {copiedKey === `parent:${parent}` ? (
                              <Check className="size-3 text-emerald-500" />
                            ) : (
                              <Copy className="size-3" />
                            )}
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className="git-history-body min-h-0 flex-1">
                  <div className="git-history-files">
                    {detail.files.map((file) => {
                      const filePath = commitDiffPath(file.path);
                      const fileCopyKey = `history-file:${detail.hash}:${filePath}`;
                      return (
                        <div
                          key={`${file.status}:${file.path}`}
                          className={`git-file-row group w-full ${historyFile === filePath ? "is-active" : ""}`}
                        >
                          <button
                            type="button"
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                            onClick={() => void openCommitFile(detail.hash, file)}
                            title={commitDiffLabel(file)}
                          >
                            <span
                              className={`git-status-badge git-status-${(file.status[0] ?? "m").toLowerCase()}`}
                            >
                              {file.status[0] ?? "M"}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-xs">
                              {commitDiffLabel(file)}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground opacity-75 transition-colors hover:bg-background hover:text-foreground sm:opacity-0 sm:group-hover:opacity-100"
                            aria-label={`复制路径 ${filePath}`}
                            title={`复制文件路径 (${filePath})`}
                            onClick={() => void copyField(fileCopyKey, filePath, "文件路径")}
                          >
                            {copiedKey === fileCopyKey ? (
                              <Check className="size-3 text-emerald-500" />
                            ) : (
                              <Copy className="size-3" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                    {detail.files.length === 0 ? (
                      <p className="git-empty">这次提交没有文件变更</p>
                    ) : null}
                  </div>
                  <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                    {working?.startsWith("history:") ? (
                      <div className="flex items-center gap-2 px-4 py-8 text-xs text-muted-foreground">
                        <LoaderCircle className="size-4 animate-spin" /> 正在读取提交差异
                      </div>
                    ) : historyFile ? (
                      <GitDiffView
                        diff={historyDiff}
                        path={historyFile}
                        fill
                        onOpenFile={openRepositoryFile}
                      />
                    ) : (
                      <p className="git-empty">选择一个文件查看这次提交的差异</p>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <p className="git-empty">选择一条提交，查看文件差异</p>
            )}
          </div>
        </div>
      )}
      {tab === "timeline" && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {operations.length === 0 ? (
            <p className="git-empty">暂无本地操作。暂存、丢弃和恢复检查点会出现在这里。</p>
          ) : (
            operations.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-2 border-b border-border px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium">{item.title}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {item.kind} · {formatShanghaiDateTime(item.createdAt)} (上海)
                  </p>
                </div>
                {item.undoable ? (
                  <button
                    className="text-[11px] text-primary"
                    onClick={() =>
                      void api(`/api/operations/${item.id}/undo`, { method: "POST" })
                        .then(() => {
                          toast.success("已撤销到该操作前的检查点");
                          void refresh();
                        })
                        .catch((error) =>
                          toast.error(error instanceof Error ? error.message : "撤销失败")
                        )
                    }
                  >
                    撤销
                  </button>
                ) : null}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
