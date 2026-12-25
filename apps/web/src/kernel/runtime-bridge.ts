import * as PluginSdk from "@codex-omni/plugin-sdk";
import * as React from "react";
import * as ReactDOM from "react-dom";
import * as JsxRuntime from "react/jsx-runtime";

export interface OmniSharedRuntime {
  React: typeof React;
  ReactDOM: typeof ReactDOM;
  JsxRuntime: typeof JsxRuntime;
  PluginSdk: typeof PluginSdk;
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
    PluginSdk
  };
  window.__OMNI_SHARED_RUNTIME__ = runtime;
  return runtime;
}

/**
 * Rewrites esbuild ESM imports of `react`, `react-dom`, `react/jsx-runtime`,
 * and `@codex-omni/plugin-sdk` to bind directly against `window.__OMNI_SHARED_RUNTIME__`
 * so dynamically compiled plugins share the exact same React 19 singleton and OmniKernel SDK.
 */
export function rewritePluginModuleImports(compiledMjs: string): string {
  const preamble = `
const __R = window.__OMNI_SHARED_RUNTIME__.React;
const __RDOM = window.__OMNI_SHARED_RUNTIME__.ReactDOM;
const __JSX = window.__OMNI_SHARED_RUNTIME__.JsxRuntime;
const __SDK = window.__OMNI_SHARED_RUNTIME__.PluginSdk;
`;

  const rewritten = compiledMjs
    .replace(
      /import\s+\*\s+as\s+([A-Za-z0-9_$]+)\s+from\s+["']react["'];?/g,
      "const $1 = __R;"
    )
    .replace(
      /import\s+([A-Za-z0-9_$]+)\s*,\s*\{([^}]+)\}\s+from\s+["']react["'];?/g,
      "const $1 = __R; const {$2} = __R;"
    )
    .replace(
      /import\s+([A-Za-z0-9_$]+)\s+from\s+["']react["'];?/g,
      "const $1 = __R;"
    )
    .replace(
      /import\s+\{([^}]+)\}\s+from\s+["']react["'];?/g,
      (_, spec: string) => `const {${spec.replace(/\bas\b/g, ":")}} = __R;`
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
      /import\s+\{([^}]+)\}\s+from\s+["']react-dom["'];?/g,
      (_, spec: string) => `const {${spec.replace(/\bas\b/g, ":")}} = __RDOM;`
    )
    .replace(
      /import\s+\{([^}]+)\}\s+from\s+["']react\/jsx-runtime["'];?/g,
      (_, spec: string) => `const {${spec.replace(/\bas\b/g, ":")}} = __JSX;`
    )
    .replace(
      /import\s+\*\s+as\s+([A-Za-z0-9_$]+)\s+from\s+["']@codex-omni\/plugin-sdk(?:\/client)?["'];?/g,
      "const $1 = __SDK;"
    )
    .replace(
      /import\s+\{([^}]+)\}\s+from\s+["']@codex-omni\/plugin-sdk(?:\/client)?["'];?/g,
      (_, spec: string) => `const {${spec.replace(/\bas\b/g, ":")}} = __SDK;`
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
  const response = await fetch(entryUrl, { credentials: "same-origin" });
  if (!response.ok) {
    throw new Error(`Failed to fetch plugin entry (${response.status}): ${entryUrl}`);
  }
  const code = await response.text();
  return loadCompiledClientPluginModule(code);
}
