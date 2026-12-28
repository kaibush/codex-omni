/**
 * Omni Extension Specification v3 (`manifest.json` & Marketplace Registry Schema).
 *
 * Combines VS Code Extension `contributes` / `activationEvents` with DeepSeek Harness
 * Cordis `inject` / `provides` / `overrides` dependency graph declarations.
 */

import { z } from "zod";

export const PLUGIN_ID_REGEX = /^(@omni-builtin\/[a-z0-9-]+|[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*)$/;
export const SEMVER_REGEX = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

export const OmniPluginKindSchema = z.enum([
  "builtin",
  "theme",
  "ui-region",
  "workbench",
  "ai-agent",
  "fullstack"
]);
export type OmniPluginKind = z.infer<typeof OmniPluginKindSchema>;

export const OmniPluginPermissionSchema = z.enum([
  // Client UI & Theme permissions
  "ui:theme", // CSS tokens, custom CSS, 2D/3D WebGL shaders, dynamic wallpapers
  "ui:statusbar", // Contribute statusbar widgets & popovers
  "ui:workbench", // Add workbench tabs, header actions, composer chips, menus, commands
  "ui:regions:wrap", // Wrap existing UI regions with decorators
  "ui:regions:override", // Completely replace core UI regions (e.g., Sidebar, Header, Composer, Shell)
  "ui:routes", // Register new top-level client routes
  // Client Workspace & AI Data permissions
  "workspace:read", // Subscribe to projects, sessions, timeline events, file trees, git status
  "workspace:write", // Create/modify sessions, write project files, stage/commit git
  "conversation:control", // Send/abort/intercept prompts, switch models, approve tool runs
  "terminal:control", // Create or send input to PTY terminal sessions
  "storage:kv", // Scoped plugin KV storage (1 MB default quota)
  // Server & AI Runtime Extension permissions (gated by CODEX_OMNI_ALLOW_SERVER_PLUGINS)
  "server:rpc", // Mount Fastify sub-routes `/api/plugins/:id/rpc/*` & WS channels
  "server:webhook", // Mount public/external webhook endpoints `/ext/:id/*`
  "server:sqlite", // Dedicated isolated SQLite database `data/plugins/:id/data.sqlite`
  "server:fs", // Server-side workspace or plugin-dir filesystem access
  "server:process", // Spawn managed child processes / system telemetry probes (e.g. nvidia-smi)
  "server:cron", // Register background scheduled jobs
  "server:ai-tools", // Register new Agent tools / MCP bridges / Provider adapters / Turn hooks
  "server:network" // Outbound HTTP/WebSocket calls from server plugin
]);
export type OmniPluginPermission = z.infer<typeof OmniPluginPermissionSchema>;

export const OmniSettingFieldSchema = z.object({
  key: z.string().min(1).max(80),
  label: z.string().min(1).max(80),
  description: z.string().max(240).optional(),
  type: z.enum(["boolean", "string", "number", "select", "color", "secret"]),
  default: z.union([z.boolean(), z.string(), z.number()]),
  options: z
    .array(z.object({ label: z.string().min(1), value: z.string() }))
    .max(50)
    .optional(),
  min: z.number().optional(),
  max: z.number().optional()
});
export type OmniSettingField = z.infer<typeof OmniSettingFieldSchema>;

export const OmniShaderContributionSchema = z.object({
  id: z.string().min(3).max(48),
  name: z.string().min(1).max(40),
  enName: z.string().max(48).optional(),
  category: z.enum(["scifi", "nature", "cosmic", "studio", "minimal"]).default("scifi"),
  vibe: z.string().max(160).optional(),
  swatch: z.tuple([z.string(), z.string()]).default(["#38bdf8", "#a855f7"]),
  is3D: z.boolean().default(false),
  includeCommon: z.boolean().default(true),
  file: z.string().max(160).optional(),
  /** Optional package-relative still frames for devices without hardware acceleration. */
  posters: z.object({ light: z.string().max(160), dark: z.string().max(160) }).optional(),
  fragmentShader: z.string().max(64_000).optional()
});
export type OmniShaderContribution = z.infer<typeof OmniShaderContributionSchema>;

export const OmniThemeContributionSchema = z.object({
  id: z.string().min(3).max(48),
  name: z.string().min(1).max(40),
  enName: z.string().max(48).optional(),
  category: z.enum(["spatial", "glass", "scifi", "avant", "minimal", "custom"]).default("custom"),
  badge: z.string().max(16).optional(),
  layoutMode: z
    .enum(["left-rail", "dock", "topbar", "right-rail", "zen-focus", "command-split"])
    .default("left-rail"),
  homeStyle: z.string().max(48).optional(),
  loginStyle: z.string().max(48).optional(),
  emptyStageStyle: z.string().max(48).optional(),
  chatStyle: z
    .enum([
      "editorial",
      "architectural",
      "terminal",
      "messenger",
      "magazine",
      "brutal-zine",
      "cyber-hud"
    ])
    .default("editorial"),
  headerPreset: z.enum(["strip", "adaptive", "minimal", "telemetry"]).optional(),
  scene: z.string().max(48).optional(),
  headerConfig: z.record(z.string(), z.unknown()).optional(),
  layoutConfig: z.record(z.string(), z.unknown()).optional(),
  description: z.string().max(260).optional(),
  layoutHint: z.string().max(96).optional(),
  liveFxLabel: z.string().max(48).optional(),
  themeColorLight: z.string().default("#ffffff"),
  themeColorDark: z.string().default("#0b1020"),
  preview: z.object({
    canvas: z.string(),
    surface: z.string(),
    sidebar: z.string(),
    accent: z.string(),
    accentSoft: z.string(),
    text: z.string(),
    border: z.string(),
    isDarkBias: z.boolean().optional()
  }),
  tokens: z.object({
    light: z.record(z.string(), z.string()).default({}),
    dark: z.record(z.string(), z.string()).default({})
  }),
  customCss: z.string().max(64_000).optional()
});
export type OmniThemeContribution = z.infer<typeof OmniThemeContributionSchema>;

export const OmniPluginManifestSchema = z.object({
  schemaVersion: z.literal(3),
  id: z
    .string()
    .min(3)
    .max(64)
    .regex(PLUGIN_ID_REGEX, "Invalid plugin ID format (e.g. 'author.my-plugin' or 'my-plugin')"),
  name: z.string().min(1).max(64),
  enName: z.string().max(64).optional(),
  version: z.string().regex(SEMVER_REGEX, "Version must follow SemVer (e.g. 1.0.0)"),
  kind: OmniPluginKindSchema,
  author: z.string().min(1).max(64),
  description: z.string().min(1).max(500),
  homepage: z.string().url().optional(),
  license: z.string().max(32).optional(),
  engines: z
    .object({
      codexOmni: z.string().default(">=0.1.22")
    })
    .default({ codexOmni: ">=0.1.22" }),

  // Lazy activation & Cordis IoC dependency graph
  activationEvents: z.array(z.string().min(1).max(96)).default(["onStartup"]),
  inject: z.array(z.string().min(1).max(64)).default([]),
  dependencies: z
    .record(
      z.string().regex(PLUGIN_ID_REGEX),
      z.string().regex(/^(?:\*|(?:>=|\^|~)?\d+\.\d+\.\d+)$/)
    )
    .optional(),
  optionalInject: z.array(z.string().min(1).max(64)).default([]),
  provides: z.array(z.string().min(1).max(64)).default([]),
  /** IDs of built-in or third-party plugins cleanly suspended while this plugin is active. */
  overrides: z.array(z.string().min(1).max(64)).default([]),

  permissions: z.array(OmniPluginPermissionSchema).default([]),

  entrypoints: z
    .object({
      client: z.string().max(160).optional(),
      style: z.string().max(160).optional(),
      server: z.string().max(160).optional()
    })
    .default({}),

  contributes: z
    .object({
      regions: z
        .array(
          z.object({
            region: z.string().min(1).max(64),
            mode: z.enum(["replace", "wrap"]),
            description: z.string().max(160).optional()
          })
        )
        .default([]),
      statusbar: z
        .array(
          z.object({
            id: z.string().min(1).max(64),
            label: z.string().min(1).max(64),
            alignment: z.enum(["left", "right"]).default("right"),
            priority: z.number().default(0)
          })
        )
        .default([]),
      views: z
        .array(
          z.object({
            id: z.string().min(1).max(64),
            container: z
              .enum(["workbench.right", "sidebar.primary", "settings.drilldown", "page.route"])
              .default("workbench.right"),
            title: z.string().min(1).max(48),
            icon: z.string().max(48).optional(),
            routePath: z.string().max(96).optional()
          })
        )
        .default([]),
      commands: z
        .array(
          z.object({
            command: z.string().min(1).max(80),
            title: z.string().min(1).max(80),
            category: z.string().max(40).optional(),
            keybinding: z.string().max(40).optional(),
            slash: z.string().max(32).optional()
          })
        )
        .default([]),
      menus: z
        .record(
          z.string(),
          z.array(
            z.object({
              command: z.string().min(1).max(80),
              group: z.string().max(40).optional(),
              when: z.string().max(120).optional()
            })
          )
        )
        .default({}),
      aiTools: z
        .array(
          z.object({
            name: z.string().min(1).max(64),
            description: z.string().min(1).max(240)
          })
        )
        .default([]),
      themes: z.array(OmniThemeContributionSchema).default([]),
      shaders: z.array(OmniShaderContributionSchema).default([]),
      configuration: z.array(OmniSettingFieldSchema).default([])
    })
    .default({
      regions: [],
      statusbar: [],
      views: [],
      commands: [],
      menus: {},
      aiTools: [],
      themes: [],
      shaders: [],
      configuration: []
    }),

  marketplace: z
    .object({
      category: z
        .enum(["layout-sidebar", "statusbar-widget", "workbench-tool", "ai-agent", "theme-shader"])
        .default("workbench-tool"),
      tags: z.array(z.string().max(24)).max(10).default([]),
      coverAsset: z.string().max(160).optional(),
      screenshots: z.array(z.string().max(160)).max(6).default([]),
      /** Default simulator stage opened when users click 'Live Preview' in Marketplace. */
      previewPreset: z
        .enum(["workspace-chat", "sidebar-focus", "statusbar-focus", "home-stage", "login-stage"])
        .default("workspace-chat")
    })
    .optional()
});

export type OmniPluginManifest = z.infer<typeof OmniPluginManifestSchema>;

export function validateOmniPluginManifest(
  input: unknown
): { ok: true; manifest: OmniPluginManifest } | { ok: false; error: string } {
  const parsed = OmniPluginManifestSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: first
        ? `${first.path.join(".") || "manifest"}: ${first.message}`
        : "Invalid plugin manifest"
    };
  }
  return { ok: true, manifest: parsed.data };
}

/** Marketplace Registry API DTOs shared between `codex-omni-studio` and `codex-omni` Host. */
export interface OmniMarketplacePackageSummary {
  id: string;
  name: string;
  enName?: string | undefined;
  version: string;
  kind: OmniPluginKind;
  author: string;
  description: string;
  category: "layout-sidebar" | "statusbar-widget" | "workbench-tool" | "ai-agent" | "theme-shader";
  tags: string[];
  permissions: OmniPluginPermission[];
  overrides: string[];
  coverUrl?: string | undefined;
  previewBundleUrl: string;
  downloadUrl: string;
  sha256: string;
  downloads: number;
  updatedAt: string;
  manifest: OmniPluginManifest;
}
