import { describe, expect, it } from "vitest";
import { codexCommands, parseCodexCommand } from "@codex-omni/protocol";
import {
  expandSlashCommand,
  extractMentions,
  insertAt,
  mentionQuery,
  slashQuery,
  slashSuggestions
} from "./composer-mentions";
import { buildSlashCommands, requiresCommandTurn, resolveSlashCommand, type ClientCommand } from "./slash-commands";

const skill = {
  name: "impeccable",
  slug: "impeccable",
  description: "Audit UI",
  source: "project" as const,
  origin: "project:.agents/skills",
  effectiveEnabled: true,
  commands: [{ name: "audit", description: "Accessibility" }]
};
const sources = {
  pluginModel: false,
  plugins: [],
  templates: [],
  skills: [skill]
};

const snapshot = (resources: ClientCommand[], version?: string) => ({
  catalogAvailable: true,
  resources,
  ...(version ? { version } : {})
});
const codexSnapshot = snapshot([
  ...Object.keys(codexCommands.native), "keymap", "worktree", "remote", "rc", ...codexCommands.internal
].map((name) => ({ kind: "native", name, description: name })));

describe("composer mentions", () => {
  it("routes every registered Codex command and keeps private debug commands out of the menu", () => {
    const options = { ...sources, client: "codex" as const, snapshot: codexSnapshot };
    const commands = buildSlashCommands(options);
    const resolve = (name: string) => resolveSlashCommand(`/${name}`, commands, options);
    for (const name of ["model", "plan", "permissions", "diff", "resume", "clear"])
      expect(resolve(name).kind, name).toBe("action");
    for (const name of ["init", "recap"]) expect(commands.find((cmd) => cmd.name === `/${name}`)?.prompt).toBeTruthy();
    for (const name of ["keymap", "worktree", "remote", "rc"]) expect(resolve(name).kind, name).toBe("terminal");
    for (const name of codexCommands.internal) {
      expect(commands.find((cmd) => cmd.name === `/${name}`)).toBeUndefined();
      expect(resolve(name).kind).toBe("error");
    }
    for (const name of Object.keys(codexCommands.native)) {
      expect(resolve(name).kind).toBe(name === "goal" ? "control" : "native");
      expect(requiresCommandTurn(`/${name}`, commands)).toBe(true);
    }
    expect(resolve("goal 完成测试")).toMatchObject({ kind: "native", native: { goal: { objective: "完成测试" } } });
    expect(resolve("goal pause")).toEqual({ kind: "control", action: "pause" });
    expect(resolve("goal clear")).toEqual({ kind: "control", action: "clear" });
    expect(resolve("goal resume --budget 1234")).toMatchObject({ kind: "native", native: { goal: { action: "resume", tokenBudget: 1234 } } });
    expect(resolve("review --base main")).toMatchObject({ native: { target: { type: "baseBranch", branch: "main" } } });
    expect(resolve("review --commit abcd")).toMatchObject({ native: { target: { type: "commit", sha: "abcd" } } });
    expect(resolve("goal/file").kind).toBe("message");
    expect(resolve("goalkeeper").kind).toBe("message");
  });

  it.each(["/compact keep", "/review --commit", "/goal --budget 0 test", "/goal --budget 10", "/goal resume --budget -1", "/goal --budget 1000000000000000000 test"])("rejects invalid command %s", (input) => {
    expect(parseCodexCommand(input)).toHaveProperty("error");
  });

  it("preserves client and plugin ownership when names overlap", () => {
    const options = { ...sources, client: "claude-code" as const, capabilities: { commands: ["goal", "doctor"], terminalCommands: ["doctor"] } };
    const commands = buildSlashCommands(options);
    expect(resolveSlashCommand("/goal pause", commands, options).kind).toBe("message");
    expect(resolveSlashCommand("/doctor", commands, options).kind).toBe("terminal");
    const custom = { ...options, client: "codex" as const, snapshot: codexSnapshot, plugins: [{ pluginId: "test", slash: "goal" }], templates: [{ command: "/keymap", name: "keymap", content: "template" }] };
    const catalog = buildSlashCommands(custom);
    expect(resolveSlashCommand("/goal test", catalog, custom).kind).toBe("plugin");
    expect(resolveSlashCommand("/keymap", catalog, custom).kind).toBe("message");
  });

  it("expands Codex file prompts with quoted, named, and positional arguments", () => {
    const commands = buildSlashCommands({
      ...sources,
      client: "codex",
      snapshot: snapshot([
        {
          kind: "prompt",
          name: "prompts:ship",
          description: "Ship",
          prompt: "$1 $BRANCH $$ $ARGUMENTS"
        }
      ])
    });
    const args = '"release notes" BRANCH="stable version"';
    expect(expandSlashCommand(`/prompts:ship ${args}`, commands)).toBe(
      `release notes stable version $ ${args}`
    );
    expect(() => expandSlashCommand("/prompts:ship main", commands)).toThrow("BRANCH=");
  });

  it("resolves Codex native plugin skills and keeps disabled skills out of both menus", () => {
    const commands = buildSlashCommands({
      ...sources,
      client: "codex",
      skills: [
        { ...skill, slug: "taste-skill", name: "design-taste" },
        { ...skill, effectiveEnabled: false }
      ],
      snapshot: snapshot([
        {
          kind: "skill",
          name: "team:文档",
          description: "Write",
          pluginId: "team",
          commands: [{ name: "doc-check", description: "Check docs" }]
        },
        { kind: "skill", name: "impeccable", description: "Installed" },
        { kind: "skill", name: "off", description: "Hidden", enabled: false }
      ])
    });
    expect(expandSlashCommand("/taste-skill demo", commands)).toBe("$design-taste demo");
    expect(expandSlashCommand("/team:文档 demo", commands)).toBe("$team:文档 demo");
    expect(expandSlashCommand("/doc-check demo", commands)).toBe("$team:文档 doc-check demo");
    expect(slashQuery("用 $team:文", 9)).toBe("$team:文");
    expect(requiresCommandTurn("用 $team:文档 demo", commands)).toBe(true);
    expect(commands.some((entry) => ["off", "impeccable"].includes(entry.name.slice(1)))).toBe(
      false
    );
  });

  it("uses the latest Claude snapshot, prioritizes real names and hides stale bridge aliases", () => {
    const options = {
      ...sources,
      client: "claude-code" as const,
      capabilities: {
        version: "2.1.337",
        commands: ["previous", "omni-project:removed"],
        terminalCommands: ["exit"],
        commandDetails: [{ kind: "command", name: "previous", description: "Previous" }]
      },
      snapshot: snapshot([
        {
          kind: "command",
          name: "team:ship",
          description: "Ship",
          aliases: ["ship", "go"],
          argumentHint: "[branch]"
        },
        { kind: "command", name: "go", description: "Go" },
        { kind: "command", name: "exit", description: "Exit", builtin: true, aliases: ["quit"] }
      ], "2.1.337"),
      resourcesAt: 2
    };
    const commands = buildSlashCommands(options);
    expect(expandSlashCommand("/ship main", commands)).toBe("/team:ship main");
    expect(expandSlashCommand("/go main", commands)).toBe("/go main");
    expect(commands.find((cmd) => cmd.name === "/ship")?.title).toContain("[branch]");
    expect(commands.find((cmd) => cmd.name === "/exit")?.source).toBe("终端专用");
    expect(resolveSlashCommand("/quit", commands, options).kind).toBe("terminal");
    expect(commands.some((cmd) => cmd.name === "/previous")).toBe(false);
    const updated = buildSlashCommands({ ...options, capabilitiesAt: 3 }).map((item) => item.name);
    expect(updated).toContain("/previous");
    expect(updated).not.toContain("/ship");
    expect(updated).not.toContain("/omni-project:removed");
  });

  it("trusts empty and upgraded SDK snapshots, and keeps unknown built-ins out of model turns", () => {
    const options = {
      ...sources,
      client: "claude-code" as const,
      capabilitiesAt: 1,
      resourcesAt: 2,
      capabilities: { version: "old", commands: ["goal", "usage"], terminalCommands: ["usage"] }
    };
    const empty = buildSlashCommands({ ...options, snapshot: snapshot([], "old") });
    expect(empty.some(({ name }) => ["/goal", "/usage"].includes(name))).toBe(false);
    const upgraded = { ...options, snapshot: snapshot([
      { kind: "command", name: "usage", description: "Usage", builtin: true, aliases: ["cost"] },
      { kind: "command", name: "new-command", description: "New", builtin: true, aliases: ["alias"] },
      { kind: "command", name: "code-review", description: "Review", builtin: true, aliases: ["review"] },
      { kind: "command", name: "clear", description: "Clear", builtin: true, aliases: ["reset"] }
    ], "new") };
    const commands = buildSlashCommands(upgraded);
    expect(commands.slice(0, 3).map(({ name }) => name)).toEqual(["/model", "/usage", "/review"]);
    expect(expandSlashCommand("/cost", commands)).toBe("/usage");
    expect(expandSlashCommand("/review branch", commands)).toBe("/code-review branch");
    expect(resolveSlashCommand("/reset", commands, upgraded).kind).toBe("action");
    expect(resolveSlashCommand("/alias", commands, upgraded).kind).toBe("terminal");
    expect(commands.find(({ name }) => name === "/new-command")?.source).toBe("Web 未适配");
  });

  it("keeps app-server routes available without a matching Codex terminal catalog", () => {
    const options = { ...sources, client: "codex" as const };
    const commands = buildSlashCommands(options);
    expect(commands.some(({ name }) => name === "/worktree")).toBe(false);
    expect(resolveSlashCommand("/goal resume", commands, options)).toMatchObject({ kind: "native", native: { goal: { action: "resume" } } });
    expect(resolveSlashCommand("/compact", commands, options).kind).toBe("native");
    expect(resolveSlashCommand("/model", commands, options).kind).toBe("action");
  });

  it("routes shortcuts via the owning skill and ranks the typed command above descriptions", () => {
    const commands = buildSlashCommands({ ...sources, client: "codex", snapshot: codexSnapshot });
    expect(slashSuggestions(commands, "/au")[0]?.name).toBe("/audit");
    expect(expandSlashCommand("/audit 页面\n保留布局", commands)).toBe(
      "$impeccable audit 页面\n保留布局"
    );
    expect(expandSlashCommand("/review", commands)).toBe("/review");
    expect(expandSlashCommand("/impeccable polish", commands)).toBe("$impeccable polish");
    expect(slashQuery("请用 $imp", 7)).toBe("$imp");
    expect(slashQuery("/tmp/file", 9)).toBeNull();
    expect(expandSlashCommand("/unknown", commands)).toBe("/unknown");
  });

  it("honors Claude plugin namespaces, disabled skills, project commands and terminal exclusions", () => {
    const commands = buildSlashCommands({
      ...sources,
      client: "claude-code",
      capabilities: {
        commands: ["/exit", "compact", "disabled", "team:ship"],
        terminalCommands: ["exit"],
        skills: ["verify"]
      },
      snapshot: { catalogAvailable: false, resources: [{ kind: "command", name: "team:ship", description: "Ship" }] },
      skills: [
        { ...skill, commandName: "omni-project:impeccable" },
        { ...skill, slug: "disabled", effectiveEnabled: false }
      ]
    });
    expect(expandSlashCommand("/audit main", commands)).toBe("/omni-project:impeccable audit main");
    expect(expandSlashCommand("$impeccable polish", commands)).toBe(
      "/omni-project:impeccable polish"
    );
    const names = commands.map((command) => command.name);
    expect(names).toEqual(expect.arrayContaining(["/compact", "/team:ship", "/verify", "/model", "/exit"]));
    for (const hidden of ["/disabled", "/usage"]) expect(names).not.toContain(hidden);
  });

  it("keeps existing plugin and template names and omits ambiguous short aliases", () => {
    const commands = buildSlashCommands({
      ...sources,
      client: "codex",
      plugins: [{ slash: "model", title: "Plugin model", pluginId: "demo" }],
      templates: [{ name: "我的计划", command: "/plan", content: "custom {{input}}" }],
      skills: [skill, { ...skill, slug: "other" }]
    });
    expect(commands.find((entry) => entry.name === "/model")?.source).toBe("插件");
    expect(expandSlashCommand("/plan task", commands)).toBe("custom task");
    expect(commands.some((entry) => entry.name === "/audit")).toBe(false);
    expect(expandSlashCommand("/impeccable:audit home", commands)).toBe("$impeccable audit home");
    expect(expandSlashCommand("/other:audit home", commands)).toBe("$other audit home");
  });

  it("expands slash commands and keeps extra instructions", () => {
    expect(expandSlashCommand("/review")).toContain("审查");
    expect(expandSlashCommand("/test 只跑 web")).toContain("只跑 web");
    expect(expandSlashCommand("hello")).toBe("hello");
    expect(
      expandSlashCommand(
        "/note 补测试",
        [{ name: "/note", title: "笔记", prompt: "项目 {{project}}：{{input}}" }],
        { projectName: "demo" }
      )
    ).toBe("项目 demo：补测试");
  });

  it("detects @file queries and extracts mention paths", () => {
    expect(mentionQuery("see @src/a", "see @src/a".length)).toEqual({ start: 4, query: "src/a" });
    expect(mentionQuery("see @src/a more", 15)).toBeNull();
    expect(extractMentions("look at @src/a.ts and @docs/readme.md")).toEqual([
      "src/a.ts",
      "docs/readme.md"
    ]);
    expect(insertAt("see @sr", 4, 7, "@src/index.ts ")).toBe("see @src/index.ts ");
    expect(slashQuery("/re", 3)).toBe("/re");
    expect(slashQuery(" /re", 4)).toBeNull();
  });
});
