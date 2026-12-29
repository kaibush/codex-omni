import {
  KeyRound,
  LayoutDashboard,
  Palette,
  Server,
  Sparkles,
  UserRound,
  type LucideIcon
} from "lucide-react";

export type SettingsScope = "hub-global" | "node-scoped";

export type SettingsSectionId =
  | "nodes"
  | "system-info"
  | "runtime"
  | "appearance"
  | "updates"
  | "providers"
  | "skills"
  | "plugins"
  | "templates"
  | "account";

export type SettingsLeaf = {
  id: SettingsSectionId;
  href: `/settings/${SettingsSectionId}`;
  scope: SettingsScope;
  title: string;
  description: string;
};

export type SettingsCollapsible = {
  title: string;
  icon: LucideIcon;
  items: SettingsLeaf[];
};

export type SettingsNavGroup = {
  id: SettingsScope;
  title: string;
  items: SettingsCollapsible[];
};

export const defaultSettingsSection: SettingsSectionId = "system-info";

export const settingsNavGroups: readonly SettingsNavGroup[] = [
  {
    id: "hub-global",
    title: "主控全局",
    items: [
      {
        title: "控制平面",
        icon: Server,
        items: [
          {
            id: "nodes",
            href: "/settings/nodes",
            scope: "hub-global",
            title: "客户端节点",
            description: "管理远程与本地客户端节点、接入令牌与通信密钥"
          }
        ]
      },
      {
        title: "模板",
        icon: Sparkles,
        items: [
          {
            id: "templates",
            href: "/settings/templates",
            scope: "hub-global",
            title: "Prompt 模板",
            description: "管理常用斜杠命令"
          }
        ]
      },
      {
        title: "账户",
        icon: UserRound,
        items: [
          {
            id: "account",
            href: "/settings/account",
            scope: "hub-global",
            title: "登录与退出",
            description: "当前登录状态与退出"
          }
        ]
      }
    ]
  },
  {
    id: "node-scoped",
    title: "客户端节点",
    items: [
      {
        title: "工作台",
        icon: LayoutDashboard,
        items: [
          {
            id: "system-info",
            href: "/settings/system-info",
            scope: "node-scoped",
            title: "系统信息",
            description: "工作台标识、CODEX_HOME 和当前运行策略"
          },
          {
            id: "runtime",
            href: "/settings/runtime",
            scope: "node-scoped",
            title: "运行与权限",
            description: "权限、发送方式和失败重试"
          },
          {
            id: "updates",
            href: "/settings/updates",
            scope: "node-scoped",
            title: "版本更新",
            description: "当前版本、GitHub Release 与更新说明"
          }
        ]
      },
      {
        title: "外观与扩展",
        icon: Palette,
        items: [
          {
            id: "appearance",
            href: "/settings/appearance",
            scope: "node-scoped",
            title: "界面与对话",
            description: "主题、字号、消息和工具显示"
          },
          {
            id: "plugins",
            href: "/settings/plugins",
            scope: "node-scoped",
            title: "Studio 广场与插件",
            description: "安装和管理主题、界面增强、工作台与全栈插件"
          }
        ]
      },
      {
        title: "连接",
        icon: KeyRound,
        items: [
          {
            id: "providers",
            href: "/settings/providers",
            scope: "node-scoped",
            title: "供应商与模型",
            description: "连接信息、默认模型和 CODEX_HOME"
          }
        ]
      },
      {
        title: "技能",
        icon: Sparkles,
        items: [
          {
            id: "skills",
            href: "/settings/skills",
            scope: "node-scoped",
            title: "Skills 技能中心",
            description: "统一管理跨客户端、宿主机与项目级 Skills"
          }
        ]
      }
    ]
  }
];

export const settingsSections: readonly SettingsLeaf[] = settingsNavGroups.flatMap((group) =>
  group.items.flatMap((item) => item.items)
);

export function findSettingsSection(id?: string): SettingsLeaf {
  return (
    settingsSections.find((item) => item.id === id) ??
    settingsSections.find((item) => item.id === defaultSettingsSection)!
  );
}

export function settingsParentOf(id: SettingsSectionId): SettingsCollapsible {
  for (const group of settingsNavGroups) {
    for (const item of group.items) {
      if (item.items.some((leaf) => leaf.id === id)) return item;
    }
  }
  return settingsNavGroups[0]!.items[0]!;
}
