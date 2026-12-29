import {
  OmniServices,
  withDeadline,
  type OmniKernel,
  type OmniDocument,
  type OmniLanguageService,
  type OmniLanguageResult
} from "@codex-omni/plugin-sdk";
import { toast } from "sonner";
import * as apiModule from "@/lib/api";
import { LOCAL_NODE_ID } from "@/lib/node-scope";
import type { RealtimeMessageListener } from "@/lib/realtime-ws";

function segment(id: string) {
  if (!id || id === "." || id === ".." || /[/\\]/.test(id)) throw new Error("无效路径");
  return encodeURIComponent(id);
}
const project = (id: string) => "/api/projects/" + segment(id);
export const json = (value: unknown, method = "POST") => ({ method, body: JSON.stringify(value) });
export function rpcUrl(id: string, path: string) {
  const base = "/api/plugins/" + segment(id) + "/rpc/";
  const url = new URL(base + path.replace(/^\/+/, ""), "https://omni.invalid");
  if (!url.pathname.startsWith(base) || /%2f|%5c/i.test(url.pathname))
    throw new Error("RPC 路径超出插件范围");
  return url.pathname + url.search;
}

const noopDisposer = () => {};

/**
 * Provide empty workspace services while the node is showing settings or the Hub overview.
 */
export function registerEmptySafeWorkspaceServices(kernel: OmniKernel) {
  const unavailable = () => Promise.reject(new Error("当前未进入节点工作区"));
  kernel.provideCoreService(OmniServices.Router, {
    get currentPath() {
      return typeof location !== "undefined" ? location.pathname : "/";
    },
    get activeProjectId() {
      return null;
    },
    get activeSessionId() {
      return null;
    },
    navigate() {},
    openHome() {},
    openProject() {},
    openSession() {},
    openSettings() {},
    subscribe: () => noopDisposer
  });
  kernel.provideCoreService(OmniServices.Projects, {
    list: () => [],
    getActive: () => null,
    create: unavailable,
    remove: unavailable,
    updatePath: unavailable,
    subscribe: () => noopDisposer
  });
  kernel.provideCoreService(OmniServices.JobsSessions, {
    listByProject: () => [],
    getActive: () => null,
    create: unavailable,
    rename: unavailable,
    setArchived: unavailable,
    removeMany: unavailable,
    rewindToTurn: unavailable,
    subscribe: () => noopDisposer
  });
  kernel.provideCoreService(OmniServices.Runtime, {
    getSnapshot: () => ({
      version: "",
      cpuPercent: 0,
      memoryPercent: 0,
      diskPercent: 0,
      wsConnected: false
    }),
    subscribe: () => noopDisposer
  });
  kernel.provideCoreService(OmniServices.Conversation, {
    getPhase: () => "idle",
    getEvents: () => [],
    loadEvents: async () => [],
    getComposerDraft: () => "",
    setComposerDraft() {},
    sendPrompt: unavailable,
    abortRun: unavailable,
    resolveApproval: unavailable,
    subscribe: () => noopDisposer
  });
}

export function createLanguageService(): OmniLanguageService {
  type Provider = Parameters<OmniLanguageService["registerProvider"]>[1];
  const providers = new Set<{ suffix: string; provide: Provider; scope: AbortController }>();
  return {
    registerProvider(extension, provide) {
      const row = {
        suffix: extension === "*" ? "" : "." + extension.toLowerCase().replace(/^\*?\./, ""),
        provide,
        scope: new AbortController()
      };
      providers.add(row);
      return () => {
        row.scope.abort();
        providers.delete(row);
      };
    },
    async analyze(document: OmniDocument) {
      const results = await Promise.all(
        [...providers]
          .filter((p) => document.path.toLowerCase().endsWith(p.suffix))
          .map(async (p) => {
            const cancel = new AbortController();
            const signal = AbortSignal.any([cancel.signal, p.scope.signal]);
            try {
              return await withDeadline(
                Promise.resolve().then(() => p.provide({ ...document }, signal)),
                1500,
                "language provider",
                signal
              );
            } catch {
              return null;
            } finally {
              cancel.abort();
            }
          })
      );
      const completions = new Set<string>();
      const merged: OmniLanguageResult = { diagnostics: [], symbols: [], definition: null };
      for (const row of results) {
        if (!row) continue;
        if (Array.isArray(row.diagnostics))
          for (const d of row.diagnostics)
            if (d && Number.isInteger(d.line) && typeof d.message === "string")
              merged.diagnostics.push(d);
        if (Array.isArray(row.symbols))
          for (const s of row.symbols)
            if (s && Number.isInteger(s.line) && typeof s.name === "string") merged.symbols.push(s);
        if (row.definition?.path) merged.definition ??= row.definition;
        if (Array.isArray(row.completions))
          for (const label of row.completions)
            if (typeof label === "string") completions.add(label);
      }
      merged.completions = [...completions];
      return merged;
    }
  };
}
export async function analyzeDocument(kernel: OmniKernel | null, doc: OmniDocument) {
  const [base, extra] = await Promise.all([
    apiModule.api<OmniLanguageResult>(project(doc.projectId) + "/language", json(doc)),
    kernel?.getOptionalService(OmniServices.Language)?.analyze(doc)
  ]);
  return extra
    ? {
        ...base,
        definition: extra.definition ?? base.definition,
        diagnostics: [...base.diagnostics, ...extra.diagnostics],
        symbols: [...base.symbols, ...extra.symbols],
        completions: extra.completions ?? []
      }
    : base;
}

export function bindClientServices(
  kernel: OmniKernel,
  listen: (handler: RealtimeMessageListener) => () => void,
  nodeId = LOCAL_NODE_ID
) {
  const requestNode = <T>(path: string, init?: RequestInit) =>
    apiModule.nodeApi<T>(nodeId, path, init);
  registerEmptySafeWorkspaceServices(kernel);

  kernel.provideScopedService(OmniServices.Rpc, (id, scope) => {
    const request = <T>(path: string, init?: RequestInit) =>
      requestNode<T>(rpcUrl(id, path), {
        ...init,
        signal: scope.signal
      });
    return {
      get: (path) => request(path),
      post: (path, body) => request(path, json(body)),
      put: (path, body) => request(path, json(body, "PUT")),
      delete: (path) => request(path, { method: "DELETE" }),
      async send(channel, payload) {
        await requestNode("/api/plugins/" + segment(id) + "/messages/" + segment(channel), {
          ...json(payload),
          signal: scope.signal
        });
      },
      subscribeChannel(channel, cb) {
        return listen((e) => {
          if (e.type === "plugin:rpc:" + id + ":" + channel) cb(e.payload);
        });
      }
    };
  });
  kernel.provideScopedService(OmniServices.Storage, (id, scope) => {
    const path = (key: string) => "/api/plugins/" + segment(id) + "/storage/" + segment(key);
    return {
      async get<T>(key: string) {
        return (
          await requestNode<{ value: T | null }>(path(key) + "?optional=1", {
            signal: scope.signal
          })
        ).value;
      },
      async set(key, value) {
        await requestNode(path(key), {
          ...json({ value }, "PUT"),
          signal: scope.signal
        });
      },
      async delete(key) {
        await requestNode(path(key), {
          method: "DELETE",
          signal: scope.signal
        });
      }
    };
  });
  kernel.provideCoreService(OmniServices.Window, {
    notify(message, level = "info") {
      toast[level](message);
    },
    async confirm(message) {
      return window.confirm(message);
    },
    async input(message, initial) {
      return window.prompt(message, initial);
    },
    openView(id) {
      void kernel
        .triggerActivationEvent("onView:" + id)
        .then(() => window.dispatchEvent(new CustomEvent("omni:open-view", { detail: id })));
    }
  });
  kernel.provideCoreService(OmniServices.Agents, {
    list: () => requestNode("/api/plugins/_runtime/agents"),
    executeTool: (id, sessionId, args) =>
      requestNode("/api/plugins/_runtime/tools", json({ id, sessionId, args }))
  });
  kernel.provideCoreService(OmniServices.Language, createLanguageService());
  kernel.provideCoreService(OmniServices.Git, {
    async getStatus(id) {
      const result = await requestNode<{
        branch?: string;
        files: { path: string; indexStatus: string; worktreeStatus: string; untracked: boolean }[];
      }>(project(id) + "/git/status");
      return {
        branch: result.branch ?? "",
        changedFiles: result.files.map((f) => ({
          path: f.path,
          status: f.untracked ? "??" : f.indexStatus + f.worktreeStatus
        }))
      };
    },
    async getDiff(id, path) {
      return (
        await requestNode<{ diff: string }>(
          project(id) + "/git/diff" + (path ? "?path=" + encodeURIComponent(path) : "")
        )
      ).diff;
    },
    async stage(id, paths) {
      await requestNode(project(id) + "/git/stage", json({ paths }));
    },
    async unstage(id, paths) {
      await requestNode(project(id) + "/git/unstage", json({ paths }));
    },
    async commit(projectId, message) {
      return kernel.hooks.runAround("git:commit", { projectId, message }, async (data) => ({
        commitHash: (
          await requestNode<{ hash: string }>(
            project(projectId) + "/git/commit",
            json({ message: data.message })
          )
        ).hash
      }));
    }
  });
  const sendInput = async (id: string, data: string) => {
    await requestNode("/api/terminals/" + segment(id) + "/input", json({ data }));
  };
  kernel.provideCoreService(OmniServices.Terminal, {
    async listProcesses(id) {
      const { items } = await requestNode<{
        items: {
          id: string;
          projectId: string;
          title: string;
          cwd: string;
          pid: number | null;
          kind: string;
        }[];
      }>("/api/terminal-processes");
      return items
        .filter((p) => p.kind === "terminal" && p.pid && (!id || id === p.projectId))
        .map(({ id, title, cwd, pid }) => ({ id, title, cwd, pid: pid! }));
    },
    async createTerminal(id, opts) {
      const result = await requestNode<{ id: string }>(
        project(id) + "/terminals",
        json({ cwd: opts?.cwd })
      );
      if (opts?.command) await sendInput(result.id, opts.command + "\r");
      return { id: result.id };
    },
    sendInput,
    async killTerminal(id) {
      await requestNode("/api/terminals/" + segment(id), { method: "DELETE" });
    }
  });
}
export function bindFiles(
  kernel: OmniKernel,
  open: (id: string, path: string, line?: number) => void
) {
  const read = (id: string, path: string) =>
    apiModule.api<{ content: string; revision: string; writable: boolean }>(
      project(id) + "/file?path=" + encodeURIComponent(path)
    );
  return kernel.provideScopedService(OmniServices.Files, () => {
    const revisions = new Map<string, string>();
    return {
      async listDirectory(id, path = "") {
        return (
          await apiModule.api<{ entries: { name: string; path: string; type: string }[] }>(
            project(id) + "/files?path=" + encodeURIComponent(path)
          )
        ).entries.map(({ name, path, type }) => ({ name, path, isDir: type === "directory" }));
      },
      async search(id, query, scope) {
        const { matches } = await apiModule.api<{ matches: { type: string }[] }>(
          project(id) +
            "/files/search?q=" +
            encodeURIComponent(query) +
            "&content=" +
            (scope === "content")
        );
        return scope === "filename" ? matches.filter((m) => m.type === "file") : matches;
      },
      async readFile(id, path) {
        const file = await read(id, path);
        revisions.set(id + "/" + path, file.revision);
        return { content: file.content, encoding: "utf8" };
      },
      async writeFile(projectId, path, content) {
        await kernel.hooks.runAround("files:write", { projectId, path, content }, async (data) => {
          const key = projectId + "/" + path;
          const revision = revisions.get(key) ?? (await read(projectId, path)).revision;
          const saved = await apiModule.api<{ revision: string }>(
            project(projectId) + "/file",
            json({ path, content: data.content, revision }, "PUT")
          );
          revisions.set(key, saved.revision);
        });
      },
      openInWorkbench: open
    };
  });
}
