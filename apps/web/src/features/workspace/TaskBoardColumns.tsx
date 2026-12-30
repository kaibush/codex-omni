import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors
} from "@dnd-kit/core";
import { GripVertical, Trash2 } from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { cn } from "@/lib/utils";
import type { WorkspaceTask } from "@/types";

const COLUMNS: Array<{ status: WorkspaceTask["status"]; label: string }> = [
  { status: "todo", label: "待处理" },
  { status: "doing", label: "进行中" },
  { status: "blocked", label: "阻塞" },
  { status: "done", label: "已完成" }
];

type TaskActions = {
  onMove: (task: WorkspaceTask, status: WorkspaceTask["status"]) => void;
  onRemove: (task: WorkspaceTask) => void;
  onOpenSession: (id: string) => void;
};

function TaskCard({
  task,
  busy,
  onMove,
  onOpenSession,
  onRemove
}: TaskActions & {
  task: WorkspaceTask;
  busy: boolean;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: task.id, disabled: busy });
  return (
    <article
      ref={setNodeRef}
      className={cn(
        "rounded-lg border border-border bg-card p-2",
        (isDragging || busy) && "opacity-50"
      )}
      aria-busy={busy}
    >
      <div className="flex items-start gap-1">
        <span
          {...listeners}
          aria-hidden="true"
          title="拖到其他列更改状态"
          className="-my-1 -ml-1 grid size-9 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing sm:size-7"
        >
          <GripVertical className="size-4" />
        </span>
        <p className="min-w-0 text-sm leading-5 font-medium [overflow-wrap:anywhere]">
          {task.title}
        </p>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <select
          className="h-9 rounded-md border bg-background px-1 text-xs sm:h-7"
          value={task.status}
          aria-label={"任务状态 · " + task.title}
          disabled={busy}
          onChange={(event) => onMove(task, event.target.value as WorkspaceTask["status"])}
        >
          {COLUMNS.map((item) => (
            <option key={item.status} value={item.status}>
              {item.label}
            </option>
          ))}
        </select>
        {task.sessionId ? (
          <button
            type="button"
            className="inline-flex items-center gap-1 text-[11px] text-primary"
            onClick={() => onOpenSession(task.sessionId!)}
          >
            {task.session ? (
              <SessionIcon session={task.session} className="size-3.5" labelled />
            ) : null}
            打开对话
          </button>
        ) : null}
        <button
          type="button"
          className="ml-auto grid size-9 sm:size-7 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          aria-label="删除任务"
          disabled={busy}
          onClick={() => onRemove(task)}
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
    </article>
  );
}

function TaskColumn({
  column,
  children
}: {
  column: (typeof COLUMNS)[number];
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.status });
  return (
    <section
      ref={setNodeRef}
      aria-label={column.label}
      className={cn(
        "min-h-24 min-w-0 rounded-xl border p-2",
        isOver ? "border-primary bg-primary/10" : "border-border bg-muted/30"
      )}
    >
      {children}
    </section>
  );
}

export default function TaskBoardColumns({
  tasks,
  busyIds,
  onDraggingChange,
  ...actions
}: TaskActions & {
  tasks: WorkspaceTask[];
  busyIds: string[];
  onDraggingChange: (dragging: boolean) => void;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [dragId, setDragId] = useState<string>();
  const dragged = tasks.find((item) => item.id === dragId);
  const finish = () => {
    setDragId(undefined);
    onDraggingChange(false);
  };
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={({ active }) => {
        setDragId(String(active.id));
        onDraggingChange(true);
      }}
      onDragCancel={finish}
      onDragEnd={({ over }) => {
        finish();
        const column = COLUMNS.find((item) => item.status === over?.id);
        if (
          column &&
          dragged &&
          dragged.status !== column.status &&
          !busyIds.includes(dragged.id)
        ) {
          actions.onMove(dragged, column.status);
        }
      }}
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((column) => {
          const items = tasks.filter((task) => task.status === column.status);
          return (
            <TaskColumn key={column.status} column={column}>
              <h3 className="px-2 py-1 text-xs font-semibold text-muted-foreground">
                {column.label} · {items.length}
              </h3>
              <div className="space-y-2">
                {items.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    busy={busyIds.includes(task.id)}
                    {...actions}
                  />
                ))}
              </div>
            </TaskColumn>
          );
        })}
      </div>
      {createPortal(
        <DragOverlay dropAnimation={null} zIndex={100} className="pointer-events-none">
          {dragged && (
            <div className="rounded-lg border border-primary bg-card p-3 text-sm text-card-foreground shadow-lg [overflow-wrap:anywhere]">
              {dragged.title}
            </div>
          )}
        </DragOverlay>,
        document.body
      )}
    </DndContext>
  );
}
