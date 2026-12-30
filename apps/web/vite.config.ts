import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, normalizePath, type Rollup } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

// The plugin runtime imports all of Lucide dynamically. Group only icons named
// by the host so each combination of lazy routes doesn't get a separate file.
function hostIconChunk(): Rollup.GetManualChunk {
  let icons: Set<string> | undefined;
  return (id, { getModuleIds, getModuleInfo }) => {
    if (!icons) {
      icons = new Set();
      const entry = Array.from(getModuleIds()).find((file) =>
        file.endsWith("/lucide-react/dist/esm/lucide-react.mjs")
      );
      const lucide = entry && getModuleInfo(entry);
      if (!lucide) return;
      const names = new Set<string>();
      for (const importer of lucide.importers) {
        for (const node of getModuleInfo(importer)?.ast?.body ?? []) {
          if (node.type !== "ImportDeclaration" || node.source.value !== "lucide-react") continue;
          for (const spec of node.specifiers) {
            if (spec.type === "ImportSpecifier" && spec.imported.type === "Identifier") {
              names.add(spec.imported.name);
            }
          }
        }
      }
      for (const [source, aliases] of Object.entries(lucide.exportedBindings ?? {})) {
        if (source.startsWith("./icons/") && aliases.some((name) => names.has(name))) {
          icons.add(normalizePath(path.resolve(path.dirname(lucide.id), source)));
        }
      }
    }
    if (icons.has(id)) return "host-icons";
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: { manualChunks: hostIconChunk(), experimentalMinChunkSize: 8 * 1024 }
    }
  },
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "src")
    }
  },
  server: {
    host: process.env.CODEX_OMNI_WEB_HOST ?? "127.0.0.1",
    allowedHosts: (process.env.CODEX_OMNI_WEB_ALLOWED_HOSTS ?? "")
      .split(",")
      .map(host => host.trim())
      .filter(Boolean),
    port: Number(process.env.CODEX_OMNI_WEB_PORT ?? 5173),
    strictPort: true,
    watch: {
      // Polling keeps HMR reliable in VMs, containers and remote-mounted workspaces.
      usePolling: true,
      interval: 300,
      ignored: ["**/apps/server/data/**", "**/*.db", "**/*.db-*", "**/node_modules/**"]
    },
    proxy: {
      "/api": {
        target: process.env.CODEX_OMNI_API_URL ?? "http://127.0.0.1:8790",
        changeOrigin: true,
        ws: true
      }
    }
  }
});
