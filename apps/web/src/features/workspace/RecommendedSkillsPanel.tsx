import { useMutation } from "@tanstack/react-query";
import {
  FRONTEND_DESIGN_REFERENCE,
  FRONTEND_SKILL_RECOMMENDATIONS,
  type SkillCatalogEntry,
  type SkillRecommendation
} from "@codex-omni/protocol";
import { Download, ExternalLink, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { SettingsCard } from "./settings/settings-ui";

type ImportResult = {
  imported: string[];
  skipped: string[];
  conflicts?: string[];
};

export function RecommendedSkillsPanel({
  skills,
  loading,
  onChanged
}: {
  skills: SkillCatalogEntry[];
  loading: boolean;
  onChanged: () => Promise<void>;
}) {
  const installed = new Set(skills.map((skill) => skill.slug));
  const redundant = skills.find((skill) => skill.slug === "frontend-design");
  const install = useMutation({
    mutationFn: (recommendation: SkillRecommendation) =>
      api<ImportResult>("/api/skills/import/git", {
        method: "POST",
        body: JSON.stringify({
          repoUrl: recommendation.repoUrl,
          sourcePaths: recommendation.sourcePaths,
          clientCompat: "all",
          enabledGlobal: false,
          overwrite: false
        })
      }),
    onSuccess: async (result) => {
      await onChanged();
      if (result.conflicts?.length) {
        toast.warning(
          `以下技能标识被其他来源占用：${result.conflicts.join("、")}。请先检查已安装项。`
        );
      } else if (result.imported.length) {
        toast.success(`已安装 ${result.imported.length} 个技能，可在技能列表按项目或全局启用`);
      } else {
        toast.success("技能已安装，可在列表中启用或检查更新");
      }
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "安装失败")
  });

  const cleanup = useMutation({
    mutationFn: (action: "disable" | "uninstall") =>
      action === "uninstall"
        ? api("/api/skills/frontend-design", { method: "DELETE" })
        : api("/api/skills/bindings", {
            method: "PUT",
            body: JSON.stringify({
              scopeType: "global",
              scopeId: "global",
              skillSlug: "frontend-design",
              mode: "disable"
            })
          }),
    onSuccess: async (_result, action) => {
      await onChanged();
      toast.success(
        action === "uninstall" ? "已卸载 frontend-design" : "已全局禁用 frontend-design"
      );
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "清理失败")
  });

  return (
    <SettingsCard
      title="常用前端技能"
      description="按用途安装到中央库，Codex 与 Claude Code 共享。新安装项默认关闭，在下方列表按需启用；设计任务每次点名一个主控，参考、动效和审查技能可配合使用。"
    >
      <div className="grid gap-3 md:grid-cols-2">
        {FRONTEND_SKILL_RECOMMENDATIONS.map((recommendation) => {
          const count = recommendation.slugs.filter((slug) => installed.has(slug)).length;
          const complete = count === recommendation.slugs.length;
          const pending = install.isPending && install.variables?.id === recommendation.id;
          return (
            <article
              key={recommendation.id}
              className="flex flex-col gap-2 rounded-xl border border-border/70 p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">{recommendation.name}</h3>
                <Badge variant="secondary" className="text-[10px]">
                  {recommendation.role}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {recommendation.description}
              </p>
              <p className="text-xs leading-relaxed">{recommendation.usage}</p>
              {recommendation.requirements ? (
                <p className="text-xs text-muted-foreground">{recommendation.requirements}</p>
              ) : null}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                <a
                  href={recommendation.repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                  aria-label={`查看 ${recommendation.name} 的源码`}
                >
                  <ExternalLink className="size-3" /> 来源
                </a>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loading || install.isPending || cleanup.isPending || complete}
                  aria-label={`${complete ? "已安装" : "安装"} ${recommendation.name}`}
                  onClick={() => install.mutate(recommendation)}
                >
                  {complete ? null : <Download className="size-3.5" />}
                  {pending ? "正在安装…" : complete ? "已安装" : count ? "补齐安装" : "安装"}
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="mt-3 rounded-xl border border-border/70 p-3.5 text-xs">
        <a
          href={FRONTEND_DESIGN_REFERENCE.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium underline underline-offset-4"
        >
          {FRONTEND_DESIGN_REFERENCE.name} <ExternalLink className="size-3" />
        </a>
        <p className="mt-1 text-muted-foreground">
          视觉参考库 · {FRONTEND_DESIGN_REFERENCE.description}
        </p>
      </div>

      {redundant ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 p-3.5">
          <div className="text-xs">
            <p className="font-medium">清理重复的设计主控</p>
            <p className="mt-1 text-muted-foreground">
              已发现 frontend-design。选择 Impeccable 或 Taste Skill
              后，可禁用或卸载重叠项。项目单独启用的设置仍优先生效。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!redundant.globalEnabled || cleanup.isPending || install.isPending}
              onClick={() => cleanup.mutate("disable")}
            >
              {redundant.globalEnabled ? "禁用 frontend-design" : "已全局禁用"}
            </Button>
            {redundant.source === "managed" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={cleanup.isPending || install.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      "卸载中央库的 frontend-design 将删除技能文件和启用设置。继续吗？"
                    )
                  )
                    cleanup.mutate("uninstall");
                }}
              >
                <Trash2 className="size-3.5" /> 卸载 frontend-design
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </SettingsCard>
  );
}
