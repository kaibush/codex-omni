import * as PluginSdk from "@codex-omni/plugin-sdk";
import type * as LucideIcons from "lucide-react";
import * as React from "react";
import * as ReactDOM from "react-dom";
import * as JsxRuntime from "react/jsx-runtime";

export interface OmniSharedRuntime {
  React: typeof React;
  ReactDOM: typeof ReactDOM;
  JsxRuntime: typeof JsxRuntime;
  PluginSdk: typeof PluginSdk;
  LucideIcons?: typeof LucideIcons | undefined;
}

declare global {
  interface Window {
    __OMNI_SHARED_RUNTIME__?: OmniSharedRuntime;
  }
}

export function installSharedPluginRuntime(): OmniSharedRuntime {
  const runtime: OmniSharedRuntime = {
    React,
    ReactDOM,
    JsxRuntime,
    PluginSdk,
    LucideIcons: window.__OMNI_SHARED_RUNTIME__?.LucideIcons
  };
  window.__OMNI_SHARED_RUNTIME__ = runtime;
  return runtime;
}

function normalizeNamedBindings(spec: string): string {
  return spec.replace(/\bas\b/g, ":");
}

/**
 * Rewrites esbuild ESM imports (including multi-line and default+named forms) of
 * `react`, `react-dom`, `react/jsx-runtime`, `lucide-react`, and `@codex-omni/plugin-sdk`
 * to bind directly against `window.__OMNI_SHARED_RUNTIME__`.
 */
export function rewritePluginModuleImports(compiledMjs: string): string {
  const preamble = `
const __R = window.__OMNI_SHARED_RUNTIME__.React;
const __RDOM = window.__OMNI_SHARED_RUNTIME__.ReactDOM;
const __JSX = window.__OMNI_SHARED_RUNTIME__.JsxRuntime;
const __SDK = window.__OMNI_SHARED_RUNTIME__.PluginSdk;
const __ICONS = window.__OMNI_SHARED_RUNTIME__.LucideIcons;
`;

  // Match one esbuild import at a time: named bindings must never span two modules.
  const modules: Record<string, string> = {
    react: "__R", "react-dom": "__RDOM", "react/jsx-runtime": "__JSX",
    "lucide-react": "__ICONS", "@codex-omni/plugin-sdk": "__SDK",
    "@codex-omni/plugin-sdk/client": "__SDK", "@codex-omni/plugin-sdk/server": "__SDK"
  };
  const rewritten = compiledMjs.replace(
    /\bimport\s+(?:([\w$]+)\s*,?\s*)?(?:\*\s+as\s+([\w$]+)|\{([^{}]*)\})?\s*from\s*["']([^"']+)["'];?/g,
    (statement, def, namespace, bindings, source) => {
      const ref = modules[source];
      if (!ref) return statement;
      return [def && `const ${def} = ${ref};`, namespace && `const ${namespace} = ${ref};`,
        bindings && `const {${normalizeNamedBindings(bindings)}} = ${ref};`].filter(Boolean).join(" ");
    }
  );

  return `${preamble}\n${rewritten}`;
}

export async function loadCompiledClientPluginModule(
  compiledMjs: string
): Promise<PluginSdk.OmniPluginDefinition> {
  const runtime = installSharedPluginRuntime();
  if (!runtime.LucideIcons && /from\s*["']lucide-react["']/.test(compiledMjs)) {
    const icons = await import("lucide-react");
    installSharedPluginRuntime().LucideIcons = icons;
  }
  const source = rewritePluginModuleImports(compiledMjs);
  const blob = new Blob([source], { type: "text/javascript" });
  const url = URL.createObjectURL(blob);
  try {
    const mod = (await import(/* @vite-ignore */ url)) as {
      default?: PluginSdk.OmniPluginDefinition;
    };
    if (!mod.default || typeof mod.default.activate !== "function") {
      throw new Error(
        "Plugin client module must default-export defineClientPlugin({ activate(ctx) {} })"
      );
    }
    return mod.default;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function loadRemoteClientPlugin(
  entryUrl: string
): Promise<PluginSdk.OmniPluginDefinition> {
  const response = await fetch(entryUrl, { credentials: "include" });
  if (!response.ok) {
    throw new Error(`Failed to fetch plugin entry (${response.status}): ${entryUrl}`);
  }
  const code = await response.text();
  return loadCompiledClientPluginModule(code);
}
