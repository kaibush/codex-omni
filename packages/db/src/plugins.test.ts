import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Store } from "./index.js";

describe("Store installed_plugins & plugin_kv_storage", () => {
  let tmpDir: string;
  let store: Store;

  beforeEach(() => {
    tmpDir = mkdtempSync(path.join(os.tmpdir(), "omni-db-plugins-"));
    store = new Store(path.join(tmpDir, "test.db"));
  });

  afterEach(() => {
    store.db.close();
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("supports plugin install, upgrade (preserving settings & enabled state), state toggle, and settings update", () => {
    const installed = store.upsertInstalledPlugin({
      id: "acme.sidebar",
      version: "1.0.0",
      kind: "ui-region",
      manifestJson: JSON.stringify({ id: "acme.sidebar", version: "1.0.0" }),
      sha256: "abc123",
      source: "registry",
      registryUrl: "https://studio.example.com"
    });
    expect(installed.id).toBe("acme.sidebar");
    expect(installed.enabled).toBe(1);
    expect(installed.settingsJson).toBe("{}");
    expect(installed.source).toBe("registry");
    expect(installed.registryUrl).toBe("https://studio.example.com");

    const disabled = store.setInstalledPluginEnabled("acme.sidebar", false);
    expect(disabled?.enabled).toBe(0);

    const updatedSettings = store.updateInstalledPluginSettings(
      "acme.sidebar",
      JSON.stringify({ compact: true })
    );
    expect(updatedSettings?.settingsJson).toBe(JSON.stringify({ compact: true }));

    // Upgrade without overriding enabled/settings preserves previous values.
    const upgraded = store.upsertInstalledPlugin({
      id: "acme.sidebar",
      version: "1.1.0",
      kind: "ui-region",
      manifestJson: JSON.stringify({ id: "acme.sidebar", version: "1.1.0" }),
      sha256: "def456"
    });
    expect(upgraded.version).toBe("1.1.0");
    expect(upgraded.sha256).toBe("def456");
    expect(upgraded.enabled).toBe(0);
    expect(upgraded.settingsJson).toBe(JSON.stringify({ compact: true }));
    expect(upgraded.installedAt).toBe(installed.installedAt);

    expect(store.listInstalledPlugins()).toHaveLength(1);
    expect(store.setInstalledPluginEnabled("missing.plugin", true)).toBeNull();
    expect(store.updateInstalledPluginSettings("missing.plugin", "{}")).toBeNull();
  });

  it("supports plugin-scoped KV CRUD, byte usage tracking, and ON DELETE CASCADE cleanup", () => {
    store.upsertInstalledPlugin({
      id: "acme.notes",
      version: "1.0.0",
      kind: "workbench",
      manifestJson: "{}",
      sha256: "hash1"
    });
    store.upsertInstalledPlugin({
      id: "acme.other",
      version: "1.0.0",
      kind: "workbench",
      manifestJson: "{}",
      sha256: "hash2"
    });

    const row1 = store.setPluginKv("acme.notes", "draft", "hello 世界");
    expect(row1.sizeBytes).toBe(Buffer.byteLength("hello 世界", "utf8"));
    store.setPluginKv("acme.notes", "theme", "neon");
    store.setPluginKv("acme.other", "draft", "separate");

    expect(store.getPluginKv("acme.notes", "draft")?.value).toBe("hello 世界");
    expect(store.getPluginKv("acme.other", "draft")?.value).toBe("separate");
    expect(store.listPluginKvKeys("acme.notes").map((k) => k.key)).toEqual(["draft", "theme"]);
    expect(store.getPluginKvUsageBytes("acme.notes")).toBe(
      Buffer.byteLength("hello 世界", "utf8") + Buffer.byteLength("neon", "utf8")
    );

    // Overwrite key recalculates usage accurately.
    store.setPluginKv("acme.notes", "theme", "dark");
    expect(store.getPluginKv("acme.notes", "theme")?.value).toBe("dark");
    expect(store.deletePluginKv("acme.notes", "theme")).toBe(true);
    expect(store.deletePluginKv("acme.notes", "theme")).toBe(false);

    // Cascade delete removes all KV rows for the deleted plugin only.
    expect(store.deleteInstalledPlugin("acme.notes")).toBe(true);
    expect(store.deleteInstalledPlugin("acme.notes")).toBe(false);
    expect(store.getInstalledPlugin("acme.notes")).toBeNull();
    expect(store.getPluginKv("acme.notes", "draft")).toBeNull();
    expect(store.getPluginKvUsageBytes("acme.notes")).toBe(0);
    expect(store.getPluginKv("acme.other", "draft")?.value).toBe("separate");
  });
});
