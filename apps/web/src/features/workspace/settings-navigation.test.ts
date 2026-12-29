import { describe, expect, it } from "vitest";
import {
  defaultSettingsSection,
  findSettingsSection,
  settingsNavGroups,
  settingsParentOf,
  settingsSections
} from "./settings-navigation";

describe("settings navigation", () => {
  it("organizes sections into hub-global and node-scoped groups", () => {
    expect(settingsNavGroups.map((group) => group.id)).toEqual(["hub-global", "node-scoped"]);
    expect(settingsNavGroups.map((group) => group.title)).toEqual(["主控全局", "客户端节点"]);
    expect(settingsNavGroups[0]?.items.map((item) => item.title)).toEqual([
      "控制平面",
      "模板",
      "账户"
    ]);
    expect(settingsNavGroups[1]?.items.map((item) => item.title)).toEqual([
      "工作台",
      "外观与扩展",
      "连接",
      "技能"
    ]);
    expect(settingsSections.map((item) => item.id)).toEqual([
      "nodes",
      "templates",
      "account",
      "system-info",
      "runtime",
      "updates",
      "appearance",
      "plugins",
      "providers",
      "skills"
    ]);
  });

  it("falls back to system information", () => {
    expect(findSettingsSection().id).toBe(defaultSettingsSection);
    expect(findSettingsSection("missing").id).toBe("system-info");
    expect(findSettingsSection("nodes").scope).toBe("hub-global");
    expect(findSettingsSection("appearance").scope).toBe("node-scoped");
    expect(findSettingsSection("plugins").scope).toBe("node-scoped");
    expect(findSettingsSection("providers").scope).toBe("node-scoped");
    expect(settingsParentOf("runtime").title).toBe("工作台");
    expect(settingsParentOf("providers").title).toBe("连接");
    expect(settingsParentOf("nodes").title).toBe("控制平面");
  });
});
