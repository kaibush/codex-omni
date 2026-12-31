import { query } from "@anthropic-ai/claude-agent-sdk";
import { PromptQueue } from "./input.js";

// Ask only for the SDK initialization response. Never submit a user message or
// run a project's session hooks and MCP servers just to open the command menu.
export async function listClaudeCommands(cwd: string, runtimeHome: string) {
  const prompts = new PromptQueue();
  const abortController = new AbortController();
  const client = query({
    prompt: prompts,
    options: {
      cwd,
      abortController,
      env: {
        PATH: process.env.PATH,
        CLAUDE_CONFIG_DIR: runtimeHome,
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1"
      },
      settingSources: ["user", "project", "local"],
      skills: "all",
      settings: { disableAllHooks: true },
      strictMcpConfig: true,
      persistSession: false
    }
  });
  const timeout = setTimeout(() => abortController.abort(), 5000);
  try {
    const snapshot = await client.initializationResult();
    return { version: snapshot.claude_code_version, commands: snapshot.commands.map((command) => ({
      name: command.name,
      description:
        "menuDescription" in command && typeof command.menuDescription === "string"
          ? command.menuDescription
          : command.description,
      argumentHint: command.argumentHint,
      aliases: command.aliases,
      builtin: command.builtin
    })) };
  } finally {
    clearTimeout(timeout);
    prompts.close();
    client.close();
  }
}
