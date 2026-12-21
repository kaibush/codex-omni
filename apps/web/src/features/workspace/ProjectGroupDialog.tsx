import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  Briefcase,
  Check,
  FlaskConical,
  Globe,
  Layers,
  Rocket,
  Search,
  Sparkles,
  Wrench
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { Project, ProjectGroup } from "@/types";
import { PROJECT_GROUP_COLORS, PROJECT_GROUP_ICONS } from "./project-groups";

export function ProjectGroupIcon({
  icon,
  className = "size-3.5",
  style
}: {
  icon?: string | null | undefined;
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
}) {
  switch (icon) {
    case "rocket":
      return <Rocket className={className} style={style} />;
    case "briefcase":
      return <Briefcase className={className} style={style} />;
    case "wrench":
      return <Wrench className={className} style={style} />;
    case "flask":
      return <FlaskConical className={className} style={style} />;
    case "sparkles":
      return <Sparkles className={className} style={style} />;
    case "globe":
      return <Globe className={className} style={style} />;
    case "archive":
      return <Archive className={className} style={style} />;
    default:
      return <Layers className={className} style={style} />;
  }
}

export function ProjectGroupFormDialog({
  open,
  onOpenChange,
  editing,
  projects,
  groups,
  initialProjectId,
  saving,
  onSubmit
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: ProjectGroup | null;
  projects: Project[];
  groups: ProjectGroup[];
  initialProjectId?: string | null;
  saving?: boolean;
  onSubmit: (payload: {
    id?: string;
    name: string;
    color: string;
    icon: string | null;
    projectIds?: string[];
  }) => void;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(PROJECT_GROUP_COLORS[0].value);
  const [icon, setIcon] = useState<string>("layers");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setColor(editing.color || PROJECT_GROUP_COLORS[0].value);
      setIcon(editing.icon || "layers");
      setSelectedIds(projects.filter((p) => p.groupId === editing.id).map((p) => p.id));
    } else {
      setName("");
      setColor(PROJECT_GROUP_COLORS[groups.length % PROJECT_GROUP_COLORS.length]!.value);
      setIcon("layers");
      setSelectedIds(initialProjectId ? [initialProjectId] : []);
    }
    setQuery("");
  }, [open, editing, projects, groups.length, initialProjectId]);

  const groupNameMap = useMemo(
    () => new Map(groups.map((item) => [item.id, item.name])),
    [groups]
  );

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (project) =>
        project.name.toLowerCase().includes(q) || project.displayPath.toLowerCase().includes(q)
    );
  }, [projects, query]);

  const toggleProject = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[86dvh] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span
              className="grid size-6 place-items-center rounded-lg"
              style={{ backgroundColor: `${color}22`, color }}
            >
              <ProjectGroupIcon icon={icon} className="size-3.5" />
            </span>
            {editing ? "编辑虚拟分组" : "新建虚拟分组"}
          </DialogTitle>
          <DialogDescription>
            用虚拟分组把不同目录下的工作区归类整理；删除分组只会取消归类，不会影响工程文件或对话。
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4 overflow-auto pr-1"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = name.trim();
            if (!trimmed) return;
            onSubmit({
              ...(editing ? { id: editing.id } : {}),
              name: trimmed,
              color,
              icon: icon === "layers" ? null : icon,
              projectIds: selectedIds
            });
          }}
        >
          <label className="field-label block">
            分组名称
            <Input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：核心产品、客户项目、AI 实验"
              maxLength={60}
              className="mt-1"
            />
          </label>

          <div>
            <div className="mb-1.5 text-xs font-medium text-muted-foreground">标识颜色</div>
            <div className="flex flex-wrap gap-2">
              {PROJECT_GROUP_COLORS.map((swatch) => {
                const active = color.toLowerCase() === swatch.value.toLowerCase();
                return (
                  <button
                    key={swatch.value}
                    type="button"
                    aria-label={`选择颜色 ${swatch.label}`}
                    title={swatch.label}
                    onClick={() => setColor(swatch.value)}
                    className={cn(
                      "grid size-7 place-items-center rounded-full transition-transform hover:scale-110",
                      active ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : ""
                    )}
                    style={{ backgroundColor: swatch.value }}
                  >
                    {active ? <Check className="size-3.5 text-white" /> : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-medium text-muted-foreground">分组图标</div>
            <div className="grid grid-cols-4 gap-1.5">
              {PROJECT_GROUP_ICONS.map((item) => {
                const active = icon === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setIcon(item.id)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition-colors",
                      active
                        ? "border-foreground bg-foreground/8 font-medium text-foreground"
                        : "border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    <ProjectGroupIcon
                      icon={item.id}
                      className="size-3.5 shrink-0"
                      style={active ? { color } : undefined}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {projects.length > 0 ? (
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>归入该分组的工程（已选 {selectedIds.length}）</span>
                {selectedIds.length > 0 ? (
                  <button
                    type="button"
                    className="text-[11px] text-muted-foreground hover:text-foreground"
                    onClick={() => setSelectedIds([])}
                  >
                    清空选择
                  </button>
                ) : null}
              </div>
              {projects.length > 5 ? (
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="筛选工程…"
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              ) : null}
              <div className="max-h-44 space-y-1 overflow-auto rounded-xl border border-border/70 bg-muted/20 p-1.5">
                {filteredProjects.map((project) => {
                  const checked = selectedIds.includes(project.id);
                  const otherGroup =
                    project.groupId && project.groupId !== editing?.id
                      ? groupNameMap.get(project.groupId)
                      : null;
                  return (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => toggleProject(project.id)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors",
                        checked ? "bg-background shadow-2xs ring-1 ring-border" : "hover:bg-muted/60"
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded border transition-colors",
                          checked
                            ? "border-foreground bg-foreground text-background"
                            : "border-muted-foreground/40"
                        )}
                      >
                        {checked ? <Check className="size-3" /> : null}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium">{project.name}</span>
                      {otherGroup ? (
                        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          现属：{otherGroup}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={!name.trim() || saving}>
              {editing ? "保存分组" : "创建分组"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
