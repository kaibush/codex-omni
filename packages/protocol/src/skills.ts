import { z } from "zod/v3";
import { clientTypeSchema } from "./clients.js";

export const skillSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/, "Skill 标识仅支持字母、数字、点、下划线和短横线");

export const skillSourceSchema = z.enum(["managed", "host", "project"]);
export type SkillSource = z.infer<typeof skillSourceSchema>;

export const skillClientCompatSchema = z.enum(["all", "codex", "claude-code"]);
export type SkillClientCompat = z.infer<typeof skillClientCompatSchema>;

export const skillScopeTypeSchema = z.enum(["global", "client", "project", "provider"]);
export type SkillScopeType = z.infer<typeof skillScopeTypeSchema>;

export const skillBindingModeSchema = z.enum(["inherit", "enable", "disable"]);
export type SkillBindingMode = z.infer<typeof skillBindingModeSchema>;

export const skillInvokedSchema = z.object({
  name: z.string().min(1).max(120),
  path: z.string().min(1).max(4096)
});
export type SkillInvoked = z.infer<typeof skillInvokedSchema>;

export const runtimeSkillsConfigSchema = z.object({
  mode: z.enum(["all", "filtered"]),
  enabledNames: z.array(z.string().min(1).max(200)).max(500).optional(),
  disabledPaths: z.array(z.string().min(1).max(4096)).max(500).optional(),
  extraRoots: z.array(z.string().min(1).max(4096)).max(64).optional(),
  pluginDirs: z.array(z.string().min(1).max(4096)).max(32).optional(),
  implicitSkillContext: z.string().max(12000).optional(),
  invoked: z.array(skillInvokedSchema).max(16).optional()
});
export type RuntimeSkillsConfig = z.infer<typeof runtimeSkillsConfigSchema>;

export const skillsSettingsSchema = z.object({
  hostSyncEnabled: z.boolean().default(true),
  crossClientProjectSkills: z.boolean().default(true),
  customRoots: z.array(z.string().trim().min(1).max(4096)).max(32).default([])
});
export type SkillsSettings = z.infer<typeof skillsSettingsSchema>;

export const skillBindingInputSchema = z.object({
  scopeType: skillScopeTypeSchema,
  scopeId: z.string().trim().min(1).max(200),
  skillSlug: skillSlugSchema,
  mode: skillBindingModeSchema
});
export type SkillBindingInput = z.infer<typeof skillBindingInputSchema>;

export const createSkillInputSchema = z.object({
  slug: skillSlugSchema,
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  content: z.string().max(400_000).optional(),
  clientCompat: skillClientCompatSchema.optional(),
  enabledGlobal: z.boolean().optional()
});
export type CreateSkillInput = z.infer<typeof createSkillInputSchema>;

export const updateSkillInputSchema = z.object({
  content: z.string().max(400_000).optional(),
  clientCompat: skillClientCompatSchema.optional(),
  enabledGlobal: z.boolean().optional()
});
export type UpdateSkillInput = z.infer<typeof updateSkillInputSchema>;

// Repository-relative skill directories, including hidden client directories.
export const gitSkillSourcePathSchema = z
  .string()
  .trim()
  .min(1)
  .max(4096)
  .refine(
    (value) =>
      value === "." ||
      (!value.includes("\\") &&
        !value.includes("\0") &&
        !value.includes(":") &&
        value.split("/").every((part) => part && part !== "." && part !== "..")),
    "请选择仓库内包含 SKILL.md 的相对目录"
  );

export const importGitSkillsInputSchema = z.object({
  repoUrl: z.string().trim().min(1).max(2048),
  branch: z.string().trim().max(200).optional(),
  sourcePaths: z.array(gitSkillSourcePathSchema).min(1).max(32).optional(),
  overwrite: z.boolean().optional(),
  clientCompat: skillClientCompatSchema.optional(),
  enabledGlobal: z.boolean().optional()
});
export type ImportGitSkillsInput = z.infer<typeof importGitSkillsInputSchema>;

export const skillCatalogEntrySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  userInvocable: z.boolean().optional(),
  allowImplicitInvocation: z.boolean().optional(),
  commandName: z.string().optional(),
  parentSlug: z.string().optional(),
  commands: z.array(z.object({ name: z.string(), description: z.string() })).optional(),
  source: skillSourceSchema,
  sourceDetail: z.string(),
  origin: z.string(),
  git: z.object({ branch: z.string().nullable(), commit: z.string() }).optional(),
  clientCompat: skillClientCompatSchema,
  path: z.string(),
  dirPath: z.string(),
  relativePath: z.string(),
  editable: z.boolean(),
  globalEnabled: z.boolean(),
  effectiveEnabled: z.boolean(),
  scopeMode: skillBindingModeSchema,
  overrides: z.array(skillSourceSchema),
  hasScripts: z.boolean(),
  hasReferences: z.boolean(),
  hasAssets: z.boolean(),
  supportedClients: z.array(clientTypeSchema),
  updatedAt: z.number().nullable()
});
export type SkillCatalogEntry = z.infer<typeof skillCatalogEntrySchema>;
