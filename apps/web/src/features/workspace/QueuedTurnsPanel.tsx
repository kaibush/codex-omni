import {
  ChevronDown,
  ChevronUp,
  Ellipsis,
  LoaderCircle,
  Paperclip,
  Pencil,
  Trash2,
  Undo2,
  X,
  Zap
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import type { QueuedTurn } from "@/types";
import { queuePreviewText, queuedAttachmentMeta } from "@/features/workspace/composer-attachments";

export function QueuedTurnsPanel({
  items,
  connected,
  insertingId,
  editingId,
  editValue,
  onEditValue,
  onBeginEdit,
  onCancelEdit,
  onSaveEdit,
  onRemove,
  onMove,
  onInsert,
  onRestore
}: {
  items: QueuedTurn[];
  connected: boolean;
  insertingId: string;
  editingId: string;
  editValue: string;
  onEditValue: (value: string) => void;
  onBeginEdit: (item: QueuedTurn) => void;
  onCancelEdit: () => void;
  onSaveEdit: (id: string, message: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: "up" | "down") => void;
  onInsert: (id: string) => void;
  onRestore: (item: QueuedTurn) => void;
}) {
  const multiple = items.length > 1;

  return (
    <section
      aria-label="待发送消息队列"
      className="-mx-3 -mt-3 mb-2.5 overflow-hidden rounded-t-[calc(1.35rem-1px)] border-b border-border/65 bg-muted/30"
    >
      {multiple ? (
        <header className="flex items-center justify-between gap-2 border-b border-border/50 px-3.5 py-1.5 text-[11px] text-muted-foreground">
          <span className="font-medium text-foreground/80">待发 · {items.length}</span>
          <span>当前任务结束后依次发送</span>
        </header>
      ) : null}

      <div className="no-scrollbar max-h-40 divide-y divide-border/50 overflow-y-auto overscroll-contain">
        {items.map((item, index) => {
          const attachments = queuedAttachmentMeta(item.options);
          const isEditing = editingId === item.id;
          const isInserting = insertingId === item.id;

          return (
            <div key={item.id} className="group px-3.5 py-2 transition-colors hover:bg-muted/35">
              {isEditing ? (
                <div className="space-y-1.5">
                  <Textarea
                    value={editValue}
                    onChange={(event) => onEditValue(event.target.value)}
                    rows={2}
                    autoFocus
                    className="min-h-14 resize-none rounded-lg border-border/80 bg-background text-xs leading-relaxed"
                    onKeyDown={(event) => {
                      if (event.key === "Escape") onCancelEdit();
                      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                        onSaveEdit(item.id, editValue);
                      }
                    }}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="hidden text-[10.5px] text-muted-foreground sm:inline">
                      Ctrl/Cmd + Enter 保存 · Esc 取消
                    </span>
                    <div className="ml-auto flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="queue-touch-target h-7 rounded-full px-2.5 text-xs"
                        onClick={onCancelEdit}
                      >
                        取消
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="queue-touch-target h-7 rounded-full px-3 text-xs"
                        disabled={!editValue.trim()}
                        onClick={() => onSaveEdit(item.id, editValue)}
                      >
                        保存
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  {multiple ? (
                    <span className="grid size-4.5 shrink-0 place-items-center rounded-full bg-background/90 font-mono text-[10px] font-medium text-muted-foreground tabular-nums">
                      {index + 1}
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-background/90 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      待发
                    </span>
                  )}

                  <button
                    type="button"
                    disabled={isInserting}
                    onClick={() => onBeginEdit(item)}
                    title="点击直接编辑待发内容"
                    className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 text-left"
                  >
                    <span className="line-clamp-2 min-w-0 break-words text-xs leading-5 text-foreground/90">
                      {queuePreviewText(item)}
                    </span>
                    {attachments.length > 0 ? (
                      <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-border/70 bg-background/80 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        <Paperclip className="size-2.5 shrink-0" />
                        <span className="truncate">
                          {attachments.length === 1
                            ? attachments[0]?.name
                            : `${attachments.length} 个附件`}
                        </span>
                      </span>
                    ) : null}
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      className="queue-touch-target grid size-6.5 place-items-center rounded-full border border-border/80 bg-background text-foreground/80 shadow-2xs transition-colors hover:border-foreground/30 hover:bg-foreground hover:text-background disabled:pointer-events-none disabled:opacity-40"
                      title={connected ? "立即插队发送" : "连接恢复后可直接插队"}
                      aria-label="直接插入队列消息"
                      disabled={!connected || Boolean(insertingId)}
                      onClick={() => onInsert(item.id)}
                    >
                      {isInserting ? (
                        <LoaderCircle className="size-3.5 animate-spin" />
                      ) : (
                        <Zap className="size-3.5" />
                      )}
                    </button>

                    <div className="sm:hidden">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            className="queue-touch-target grid size-6 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                            aria-label="队列消息更多操作"
                          >
                            <Ellipsis className="size-3.5" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" side="top">
                          <DropdownMenuGroup>
                            {multiple ? (
                              <>
                                <DropdownMenuItem
                                  className="min-h-11"
                                  disabled={index === 0}
                                  onSelect={() => onMove(item.id, "up")}
                                >
                                  <ChevronUp data-icon="inline-start" />
                                  上移
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="min-h-11"
                                  disabled={index === items.length - 1}
                                  onSelect={() => onMove(item.id, "down")}
                                >
                                  <ChevronDown data-icon="inline-start" />
                                  下移
                                </DropdownMenuItem>
                              </>
                            ) : null}
                            <DropdownMenuItem
                              className="min-h-11"
                              disabled={isInserting}
                              onSelect={() => onRestore(item)}
                            >
                              <Undo2 data-icon="inline-start" />
                              放回输入框
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="min-h-11"
                              disabled={isInserting}
                              onSelect={() => onBeginEdit(item)}
                            >
                              <Pencil data-icon="inline-start" />
                              编辑消息
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="min-h-11"
                              variant="destructive"
                              disabled={isInserting}
                              onSelect={() => onRemove(item.id)}
                            >
                              <Trash2 data-icon="inline-start" />
                              移除
                            </DropdownMenuItem>
                          </DropdownMenuGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    <div className="hidden items-center gap-0.5 sm:flex">
                      {multiple ? (
                        <>
                          <button
                            type="button"
                            aria-label="上移队列消息"
                            title="上移"
                            disabled={index === 0}
                            onClick={() => onMove(item.id, "up")}
                            className="grid size-6 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                          >
                            <ChevronUp className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="下移队列消息"
                            title="下移"
                            disabled={index === items.length - 1}
                            onClick={() => onMove(item.id, "down")}
                            className="grid size-6 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                          >
                            <ChevronDown className="size-3.5" />
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        aria-label="放回输入框"
                        title="放回输入框"
                        disabled={isInserting}
                        onClick={() => onRestore(item)}
                        className="grid size-6 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                      >
                        <Undo2 className="size-3" />
                      </button>
                      <button
                        type="button"
                        aria-label="编辑队列消息"
                        title="编辑"
                        disabled={isInserting}
                        onClick={() => onBeginEdit(item)}
                        className="grid size-6 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                      >
                        <Pencil className="size-3" />
                      </button>
                      <button
                        type="button"
                        aria-label="删除队列消息"
                        title="移除"
                        disabled={isInserting}
                        onClick={() => onRemove(item.id)}
                        className="grid size-6 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:pointer-events-none disabled:opacity-30"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
