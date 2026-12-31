import { describe, expect, it } from "vitest";
import { checkCodexTurnCommand, codexCommandCatalog } from "./client-commands.js";
import catalog from "./codex-slash-catalog.json" with { type: "json" };

describe("Codex command discovery", () => {
  it("uses the catalog only for the matching binary version", () => {
    expect(codexCommandCatalog(catalog.version).map(({ name }) => name)).toEqual(
      expect.arrayContaining(["compact", "keymap", "remote", "rc"])
    );
    expect(codexCommandCatalog("0.0.0")).toEqual([]);
    expect(codexCommandCatalog(undefined)).toEqual([]);
  });

  it("rejects terminal commands even with multiline arguments", async () => {
    await expect(checkCodexTurnCommand("/keymap\noption\nvalue")).rejects.toThrow("/keymap");
    await expect(checkCodexTurnCommand("/remote --help")).rejects.toThrow("/remote");
    await expect(checkCodexTurnCommand("/model")).rejects.toThrow("/model");
  });

  it("preserves supported routes, skill invocations and regular text", async () => {
    for (const message of ["/goal objective", "/review --base main", "$skill arguments", "/custom prompt", "/tmp/project"])
      await expect(checkCodexTurnCommand(message)).resolves.toBeUndefined();
    await expect(checkCodexTurnCommand("/plan\nfirst task\nsecond task", "plan")).resolves.toBeUndefined();
  });
});
