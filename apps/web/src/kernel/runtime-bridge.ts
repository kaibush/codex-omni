import * as PluginSdk from "@codex-omni/plugin-sdk";
import * as LucideIcons from "lucide-react";
import * as React from "react";
import * as ReactDOM from "react-dom";
import * as JsxRuntime from "react/jsx-runtime";

export interface OmniSharedRuntime {
  React: typeof React;
  ReactDOM: typeof ReactDOM;
  JsxRuntime: typeof JsxRuntime;
  PluginSdk: typeof PluginSdk;
  LucideIcons: typeof LucideIcons;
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
    LucideIcons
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

  const rewritten = compiledMjs
    .replace(
      /import\s+\*\s+as\s+([A-Za-z0-9_$]+)\s+from\s+["']react["'];?/g,
      "const $1 = __R;"
    )
    .replace(
      /import\s+([A-Za-z0-9_$]+)\s*,\s*\{([\s\S]*?)\}\s+from\s+["']react["'];?/g,
      (_, defName: string, spec: string) =>
        `const ${defName} = __R; const {${normalizeNamedBindings(spec)}} = __R;`
    )
    .replace(
      /import\s+([A-Za-z0-9_$]+)\s+from\s+["']react["'];?/g,
      "const $1 = __R;"
    )
    .replace(
      /import\s+\{([\s\S]*?)\}\s+from\s+["']react["'];?/g,
      (_, spec: string) => `const {${normalizeNamedBindings(spec)}} = __R;`
    )
    .replace(
      /import\s+\*\s+as\s+([A-Za-z0-9_$]+)\s+from\s+["']react-dom["'];?/g,
      "const $1 = __RDOM;"
    )
    .replace(
      /import\s+([A-Za-z0-9_$]+)\s+from\s+["']react-dom["'];?/g,
      "const $1 = __RDOM;"
    )
    .replace(
      /import\s+\{([\s\S]*?)\}\s+from\s+["']react-dom["'];?/g,
      (_, spec: string) => `const {${normalizeNamedBindings(spec)}} = __RDOM;`
    )
    .replace(
      /import\s+\{([\s\S]*?)\}\s+from\s+["']react\/jsx-runtime["'];?/g,
      (_, spec: string) => `const {${normalizeNamedBindings(spec)}} = __JSX;`
    )
    .replace(
      /import\s+\*\s+as\s+([A-Za-z0-9_$]+)\s+from\s+["']lucide-react["'];?/g,
      "const $1 = __ICONS;"
    )
    .replace(
      /import\s+\{([\s\S]*?)\}\s+from\s+["']lucide-react["'];?/g,
      (_, spec: string) => `const {${normalizeNamedBindings(spec)}} = __ICONS;`
    )
    .replace(
      /import\s+\*\s+as\s+([A-Za-z0-9_$]+)\s+from\s+["']@codex-omni\/plugin-sdk(?:\/(?:client|server))?["'];?/g,
      "const $1 = __SDK;"
    )
    .replace(
      /import\s+\{([\s\S]*?)\}\s+from\s+["']@codex-omni\/plugin-sdk(?:\/(?:client|server))?["'];?/g,
      (_, spec: string) => `const {${normalizeNamedBindings(spec)}} = __SDK;`
    );

  return `${preamble}\n${rewritten}`;
}

export async function loadCompiledClientPluginModule(
  compiledMjs: string
): Promise<PluginSdk.OmniPluginDefinition> {
  installSharedPluginRuntime();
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
