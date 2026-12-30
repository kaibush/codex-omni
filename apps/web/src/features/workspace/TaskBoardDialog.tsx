import { lazy, Suspense, useRef, useState } from "react";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckSquare, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import type { WorkspaceTask } from "@/types";

const TaskBoardColumns = lazy(() => import("./TaskBoardColumns"));

type TaskChange =
  | { action: "move"; task: WorkspaceTask; status: WorkspaceTask["status"] }
  | { action: "remove"; task: WorkspaceTask };

export function TaskBoardDialog({
  open,
  onOpenChange,
  projectId,
  sessionId,
  planText,
  onOpenSession
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  sessionId?: string;
  planText?: string;
  onOpenSession: (sessionId: string) => void;
}) {
  const qc = useQueryClient();
  const titleInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const tasks = useQuery({
    queryKey: ["tasks", projectId],
    queryFn: () => api<WorkspaceTask[]>(`/api/projects/${projectId}/tasks`),
    enabled: open && Boolean(projectId)
  });
  const create = useMutation({
    mutationFn: (input: { title: string; status?: WorkspaceTask["status"] }) =>
      api(`/api/projects/${projectId}/tasks`, {
        method: "POST",
        body: JSON.stringify({
          title: input.title,
          status: input.status ?? "todo",
          ...(sessionId ? { sessionId } : {})
        })
      }),
    onError: (error) => toast.error(error.message || "添加任务失败"),
    onSuccess: async () => {
      setTitle("");
      await qc.invalidateQueries({ queryKey: ["tasks", projectId] });
    }
  });
  const [dragging, setDragging] = useState(false);
  const mutationKey = ["task-change", projectId];
  const busyIds = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: (mutation) => (mutation.state.variables as TaskChange).task.id
  });
  const change = useMutation({
    mutationKey,
    mutationFn: (input: TaskChange) => {
      const { task } = input;
      const url = "/api/tasks/" + task.id;
      if (input.action === "remove") return api(url, { method: "DELETE" });
      return api(url, {
        method: "PUT",
        body: JSON.stringify({ title: task.title, status: input.status })
      });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "任务更新失败"),
    onSettled: (_, __, { task }) => qc.invalidateQueries({ queryKey: ["tasks", task.projectId] })
  });
  const fromPlan = useMutation({
    mutationFn: () =>
      api<WorkspaceTask[]>(`/api/projects/${projectId}/tasks/from-plan`, {
        method: "POST",
        body: JSON.stringify({ text: planText, sessionId })
      }),
    onSuccess: async (created: WorkspaceTask[]) => {
      await qc.invalidateQueries({ queryKey: ["tasks", projectId] });
      toast.success(`已从计划生成 ${created.length} 个任务`);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "生成任务失败")
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setDragging(false);
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="max-h-[88dvh] sm:w-[min(96vw,1100px)]"
        onEscapeKeyDown={(event) => {
          if (dragging) event.preventDefault();
        }}
      >
        <DialogTitle className="flex items-center gap-2">
          <CheckSquare className="size-4" /> 任务看板
        </DialogTitle>
        <DialogDescription>拖动卡片左侧手柄，或用下拉菜单更改任务状态。</DialogDescription>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const value = title.trim();
            if (!value) return;
            create.mutate({ title: value });
          }}
        >
          <Input
            ref={titleInput}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="添加任务…"
            className="min-w-0 flex-1"
          />
          <Button type="submit" disabled={!title.trim() || create.isPending}>
            <Plus className="size-4" /> 添加
          </Button>
          {planText ? (
            <Button
              type="button"
              variant="outline"
              disabled={fromPlan.isPending}
              onClick={() => fromPlan.mutate()}
            >
              从计划生成
            </Button>
          ) : null}
        </form>
        <Suspense fallback={<p>正在加载看板…</p>}>
          <TaskBoardColumns
            tasks={tasks.data ?? []}
            busyIds={busyIds}
            onDraggingChange={(active) => {
              // Mobile browsers can scroll back to the focused input during a drag.
              if (active) titleInput.current?.blur();
              setDragging(active);
            }}
            onMove={(task, status) => change.mutate({ action: "move", task, status })}
            onRemove={(task) => change.mutate({ action: "remove", task })}
            onOpenSession={onOpenSession}
          />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}
