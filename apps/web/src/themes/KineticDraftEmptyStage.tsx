import { type ComponentType } from "react";
import {
  ArrowUpRight,
  History,
  LoaderCircle,
  MessageSquarePlus,
  Pin,
  Play,
  Sparkles
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { Button } from "@/components/ui/button";
import { playDetentClick, playShutterSnap } from "@/lib/tactile-audio";
import { formatCompactDateTime } from "@/lib/utils";
import type { Session } from "@/types";
import { KineticFracturedWord } from "./KineticDraftHome";

export type QuickStartBlueprint = {
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
  prompt: string;
};

export type ThemeEmptyProjectStageProps = {
  recentSessions: Session[];
  latestSession?: Session | undefined;
  sessionsPending: boolean;
  startSessionPending: boolean;
  providerNames: Map<string, string>;
  projectDisplayPath?: string | undefined;
  onOpenSession: (sessionId: string) => void;
  beginNewSession: () => void;
  onShowRecent?: (() => void) | undefined;
};

export type ThemeEmptySessionStageProps = {
  quickStartPrompts: ReadonlyArray<QuickStartBlueprint>;
  projectDisplayPath?: string | undefined;
  sessionTitle?: string | undefined;
  onPickPrompt: (prompt: string) => void;
  onSubmitPrompt?: ((prompt: string) => void) | undefined;
};

export function KineticDraftEmptyProjectStage({
  recentSessions,
  latestSession,
  sessionsPending,
  startSessionPending,
  providerNames,
  projectDisplayPath,
  onOpenSession,
  beginNewSession,
  onShowRecent
}: ThemeEmptyProjectStageProps) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-7 py-6 sm:py-10">
      {/* Sculpted Optical Hero Plate */}
      <div className="kinetic-gallery-plate relative overflow-hidden rounded-3xl px-6 py-9 sm:px-10 sm:py-11">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-0 h-56 w-80 opacity-80"
          style={{
            background:
              "radial-gradient(circle, var(--live-accent-soft) 0%, transparent 72%)"
          }}
        />

        <div className="relative z-[1] flex flex-col items-start gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/80 px-3 py-1 font-mono text-[10.5px] font-medium tracking-[0.16em] text-foreground uppercase">
              <Sparkles className="size-3 text-[var(--live-accent)]" />
              KINETIC ATELIER · WORKSPACE
            </span>
            {projectDisplayPath ? (
              <span className="max-w-[20rem] truncate rounded-full border border-border/70 bg-muted/60 px-3 py-1 font-mono text-[11px] text-muted-foreground sm:max-w-md">
                {projectDisplayPath}
              </span>
            ) : null}
          </div>

          <div className="space-y-2">
            <h2 className="studio-display text-[clamp(1.65rem,2.8vw,2.35rem)] leading-[1.12] font-bold tracking-[-0.035em] text-foreground">
              <KineticFracturedWord
                text={latestSession ? "接管工程上下文，继续推进" : "开启此工程的首条实时会话"}
              />
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
              {sessionsPending
                ? "正在同步工程会话轨迹…"
                : latestSession
                  ? "一键回到最近一次推理现场，或新建独立会话并行探索新方案。"
                  : "所有推理链、终端命令流与代码 Diff 均在同一全幅画境中实时演进。"}
            </p>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            {latestSession ? (
              <Button
                size="lg"
                className="h-10 rounded-xl px-5 shadow-xs transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "var(--live-accent)",
                  color: "var(--live-accent-fg, #ffffff)"
                }}
                disabled={startSessionPending}
                onClick={() => {
                  playShutterSnap();
                  onOpenSession(latestSession.id);
                }}
              >
                <SessionIcon
                  session={latestSession}
                  className="text-white"
                  labelled
                />
                继续最近对话
                <ArrowUpRight className="size-4" />
              </Button>
            ) : null}
            <Button
              size="lg"
              variant={latestSession ? "outline" : "default"}
              className="h-10 rounded-xl px-4.5"
              style={
                !latestSession
                  ? { backgroundColor: "var(--live-accent)", color: "#ffffff" }
                  : undefined
              }
              disabled={startSessionPending}
              onClick={() => {
                playShutterSnap();
                beginNewSession();
              }}
            >
              <MessageSquarePlus className="size-4" />
              新建工程对话
            </Button>
            {onShowRecent ? (
              <Button
                variant="ghost"
                size="lg"
                className="h-10 rounded-xl px-3.5 text-muted-foreground hover:text-foreground"
                onClick={() => {
                  playDetentClick();
                  onShowRecent();
                }}
              >
                <History className="size-4" />
                历史索引
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {/* 2-Column Sculpted Session Archive */}
      {sessionsPending ? (
        <div className="kinetic-gallery-plate flex items-center justify-center gap-2 rounded-2xl py-10 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
          正在读取工程会话…
        </div>
      ) : recentSessions.length > 0 ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="font-mono text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
              工程会话轨迹 · {recentSessions.length}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {recentSessions.map((session) => (
              <button
                key={session.id}
                type="button"
                onClick={() => {
                  playShutterSnap();
                  onOpenSession(session.id);
                }}
                className="kinetic-gallery-plate group flex min-w-0 items-center gap-3.5 rounded-2xl px-4 py-3.5 text-left hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border/75 bg-muted/55 text-foreground transition-colors group-hover:border-[var(--live-accent-border)] group-hover:bg-[var(--live-accent-soft)]">
                  <SessionIcon session={session} labelled />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1.5">
                    {session.pinnedAt ? (
                      <Pin className="size-3 shrink-0 text-[var(--live-accent)]" />
                    ) : null}
                    <span className="truncate text-sm font-semibold text-foreground">
                      {session.title}
                    </span>
                  </span>
                  <span className="mt-1 block truncate font-mono text-[11px] text-muted-foreground">
                    {[
                      formatCompactDateTime(session.lastMessageAt ?? session.updatedAt),
                      session.providerId ? providerNames.get(session.providerId) : null
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <ArrowUpRight className="size-4 shrink-0 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--live-accent)]" />
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function KineticDraftEmptySessionStage({
  quickStartPrompts,
  projectDisplayPath,
  onPickPrompt,
  onSubmitPrompt
}: ThemeEmptySessionStageProps) {
  return (
    <div className="mx-auto flex min-h-[46dvh] w-full max-w-3xl flex-col justify-center gap-7 py-6 sm:min-h-[54vh] sm:py-10">
      <div className="space-y-3 text-left">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/85 px-3 py-1 font-mono text-[10.5px] font-medium tracking-[0.16em] text-foreground uppercase backdrop-blur-md">
            <span
              className="size-1.5 rounded-full"
              style={{ backgroundColor: "var(--live-accent)" }}
            />
            ATELIER EXECUTION STAGE · READY
          </span>
          {projectDisplayPath ? (
            <span className="max-w-[18rem] truncate rounded-full border border-border/70 bg-muted/60 px-3 py-1 font-mono text-[11px] text-muted-foreground sm:max-w-sm">
              {projectDisplayPath}
            </span>
          ) : null}
        </div>

        <h2 className="studio-display text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.1] font-bold tracking-[-0.036em] text-foreground">
          <KineticFracturedWord text="载入工程蓝图，或直接下达指令" />
        </h2>
        <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
          点击任意蓝图填入指令舱补充细节，或点右侧快捷触发直接启动推理与工具执行轨。
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {quickStartPrompts.map(({ icon: Icon, title, description, prompt }, idx) => (
          <div
            key={title}
            className="kinetic-gallery-plate group relative flex flex-col justify-between gap-3.5 rounded-2xl p-4.5"
          >
            <button
              type="button"
              onClick={() => {
                playDetentClick();
                onPickPrompt(prompt);
              }}
              className="flex w-full items-start gap-3.5 text-left focus-visible:outline-none"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border/75 bg-muted/60 text-foreground transition-colors duration-200 group-hover:border-[var(--live-accent-border)] group-hover:bg-[var(--live-accent)] group-hover:text-[var(--live-accent-fg,#ffffff)]">
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="studio-display truncate text-[15px] font-bold text-foreground">
                    {title}
                  </span>
                  <span className="font-mono text-[10.5px] text-muted-foreground">
                    0{idx + 1}
                  </span>
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                  {description}
                </span>
              </span>
            </button>

            <div className="flex items-center justify-between border-t border-border/60 pt-2.5">
              <button
                type="button"
                onClick={() => {
                  playDetentClick();
                  onPickPrompt(prompt);
                }}
                className="font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground"
              >
                填入编辑 →
              </button>
              {onSubmitPrompt ? (
                <button
                  type="button"
                  onClick={() => {
                    playShutterSnap();
                    onSubmitPrompt(prompt);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--live-accent-soft)] px-2.5 py-1 font-mono text-[10.5px] font-semibold text-[var(--live-accent)] transition-opacity hover:opacity-85"
                >
                  <Play className="size-2.5 fill-current" />
                  立即执行
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
