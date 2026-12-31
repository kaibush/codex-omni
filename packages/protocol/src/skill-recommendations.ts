export type SkillRecommendation = {
  id: string;
  name: string;
  role: string;
  description: string;
  usage: string;
  requirements?: string;
  repoUrl: string;
  sourcePaths: string[];
  slugs: string[];
};

// Install one canonical distribution per skill, never every client copy or
// unrelated skill in these multi-skill repositories. Keep upstream files intact.
export const FRONTEND_SKILL_RECOMMENDATIONS: SkillRecommendation[] = [
  {
    id: "impeccable",
    name: "Impeccable",
    role: "设计主控",
    description: "后台、Dashboard、产品界面和旧页面改造。包含设计审查、可访问性检查与收尾打磨。",
    usage: "/impeccable init → /impeccable critique → /impeccable polish",
    requirements: "部分命令需要下载 Impeccable 引擎；浏览器检查需要本机浏览器。",
    repoUrl: "https://github.com/pbakaus/impeccable",
    sourcePaths: [".agents/skills/impeccable"],
    slugs: ["impeccable"]
  },
  {
    id: "taste-skill",
    name: "Taste Skill",
    role: "设计主控",
    description: "官网、落地页和作品集的美术指导、页面构建与响应式浏览器检查。",
    usage: "使用 $taste-skill 构建页面；与 Impeccable 每次选一个主导。",
    requirements: "完整脚本流程需要 Node.js 22+；视觉检查需要 Chrome 或 Edge。",
    repoUrl: "https://github.com/Leonxlnx/taste-skill",
    sourcePaths: ["skills/taste-skill"],
    slugs: ["taste-skill"]
  },
  {
    id: "ui-ux-pro-max",
    name: "UI/UX Pro Max",
    role: "设计参考",
    description: "可搜索的配色、字体、风格、图表与技术栈参考库，适合多页面设计系统。",
    usage: "需要查色板或字体时点名 $ui-ux-pro-max，遵循项目 DESIGN.md。",
    requirements: "本地检索需要 Python 3，无额外 Python 依赖。",
    repoUrl: "https://github.com/nextlevelbuilder/ui-ux-pro-max-skill",
    sourcePaths: [".claude/skills/ui-ux-pro-max"],
    slugs: ["ui-ux-pro-max"]
  },
  {
    id: "emil-motion",
    name: "Emil · 动效与微交互",
    role: "动效补充",
    description: "弹簧、缓动、弹出原点、组件手感，以及已有动画的性能与中断检查。",
    usage: "新动效用 $emil-design-eng；已有动效用 /improve-animations review。",
    repoUrl: "https://github.com/emilkowalski/skills",
    sourcePaths: ["skills/emil-design-eng", "skills/improve-animations"],
    slugs: ["emil-design-eng", "improve-animations"]
  },
  {
    id: "web-design-guidelines",
    name: "Vercel Web Design Guidelines",
    role: "上线审查",
    description: "检查可访问性、焦点、键盘操作、响应式与文案；规则随技能提供，可离线审查。",
    usage: "完成页面后调用 /web-design-guidelines，并指定要审查的文件。",
    repoUrl: "https://github.com/vercel-labs/agent-skills",
    sourcePaths: ["skills/web-design-guidelines"],
    slugs: ["web-design-guidelines"]
  }
];

export const FRONTEND_DESIGN_REFERENCE = {
  name: "awesome-design-md",
  url: "https://github.com/VoltAgent/awesome-design-md",
  description: "选择接近目标风格的 DESIGN.md，放入项目根目录，作为设计 Token 与组件规范。"
};
