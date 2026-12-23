import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Loader2, Volume2, VolumeX } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { api, setCsrf } from "@/lib/api";
import { syncVisoraUser } from "@/lib/visora";
import { DEFAULT_DOCUMENT_TITLE, useDocumentTitle } from "@/lib/document-title";
import { playDetentClick, playShutterSnap, useTactileSound } from "@/lib/tactile-audio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ThemeSwitch } from "@/components/theme-switch";
import { FracturedWord } from "@/components/ui/motion-primitives";

type SpecStageId = "runtime" | "bridge" | "workspace" | "stream";

type SpecStage = {
  id: SpecStageId;
  index: string;
  code: string;
  title: string;
  metric: string;
  detail: string;
  busPath: string;
};

const SPEC_STAGES: readonly SpecStage[] = [
  {
    id: "runtime",
    index: "01",
    code: "DUAL ENGINE",
    title: "Codex + Claude Code 同台调度",
    metric: "SESSION-ISOLATED",
    detail: "按会话持久绑定供应商、模型目录、思考强度与沙盒权限，热切换不丢失上下文。",
    busPath: "CLIENT_SELECT -> PROVIDER_CATALOG -> THREAD_POLICY"
  },
  {
    id: "bridge",
    index: "02",
    code: "STDIO / PTY",
    title: "独立 Bridge Worker 双向信道",
    metric: "ZERO-BLOCKING",
    detail: "独立进程托管 app-server 与原生交互终端，断线重连后从断点游标无损补齐。",
    busPath: "FASTIFY_WS <-> BRIDGE_WORKER <-> PTY_DAEMON"
  },
  {
    id: "workspace",
    index: "03",
    code: "FS + GIT DIFF",
    title: "本地代码树、检索与差异检视",
    metric: "GIT-AWARE",
    detail: "遵循 .gitignore 的极速文件检索、块级 hunk 暂存回退与实时变更监听。",
    busPath: "GIT_LS_FILES -> UNIFIED_DIFF -> CHECKPOINT_RESTORE"
  },
  {
    id: "stream",
    index: "04",
    code: "EXECUTION RAIL",
    title: "60fps 增量思考与工具执行轨",
    metric: "16MS FRAME",
    detail: "运行中自动展开实时命令与推理输出，完成后收拢单行摘要并支持逐项钻取。",
    busPath: "DELTA_PATCH -> RAF_FLUSH -> COLLAPSED_SUMMARY"
  }
];

function useUtcLocalClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())} // ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

export function Login({ onLogin }: { onLogin: () => void }) {
  useDocumentTitle(DEFAULT_DOCUMENT_TITLE);
  const [mode, setMode] = useState<"loading" | "setup" | "login">("loading");
  const [activeStage, setActiveStage] = useState<SpecStageId>("runtime");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [soundOn, toggleSound] = useTactileSound();
  const clockLabel = useUtcLocalClock();

  useEffect(() => {
    api<{ setupRequired: boolean }>("/api/auth/status")
      .then((result) => setMode(result.setupRequired ? "setup" : "login"))
      .catch(() => setMode("login"));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const idx = Number(event.key) - 1;
      if (idx >= 0 && idx < SPEC_STAGES.length) {
        const next = SPEC_STAGES[idx];
        if (next) {
          setActiveStage(next.id);
          playDetentClick();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    playShutterSnap();
    try {
      if (mode === "setup") {
        if (password !== confirmPassword) throw new Error("两次输入的密码不一致");
        if (password.length < 8) throw new Error("密码至少 8 位");
      }
      const result = await api<{
        csrfToken: string;
        user?: { id: string; username: string };
      }>(mode === "setup" ? "/api/auth/setup" : "/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password })
      });
      setCsrf(result.csrfToken);
      if (result.user?.id) syncVisoraUser({ id: result.user.id, name: result.user.username });
      onLogin();
    } catch (reason) {
      setError(String(reason instanceof Error ? reason.message : reason));
    } finally {
      setBusy(false);
    }
  };

  if (mode === "loading") {
    return (
      <main className="grid h-full min-h-0 w-full flex-1 place-items-center bg-background text-sm text-muted-foreground lg:min-h-svh">
        <Loader2 className="size-5 animate-spin" />
      </main>
    );
  }

  const handleMobileInputFocus = (event: React.FocusEvent<HTMLInputElement>) => {
    const target = event.currentTarget;
    window.setTimeout(() => {
      target.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 120);
  };

  const isSetup = mode === "setup";
  const currentSpec = SPEC_STAGES.find((s) => s.id === activeStage) ?? SPEC_STAGES[0]!;
  const activeStageIndex = SPEC_STAGES.findIndex((s) => s.id === activeStage);

  return (
    <main className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-background lg:grid lg:min-h-svh lg:grid-cols-2">
      {/* Left 50%: Hard Split-Bleed Architectural Drafting Plate (Daylight Concrete / Basalt) */}
      <section
        aria-label="系统架构概览"
        className="relative hidden min-h-0 flex-row overflow-hidden border-r border-border bg-[var(--studio-canvas)] text-foreground lg:flex"
      >
        {/* Vertical-RL Marginal Architectural Colophon Spine */}
        <aside
          aria-hidden="true"
          className="flex w-11 shrink-0 flex-col items-center justify-between border-r border-border/80 bg-background/60 py-6 font-mono text-[10px] tracking-[0.22em] text-muted-foreground uppercase select-none"
        >
          <span className="omni-vertical-spine">CODEX OMNI // SPEC 00</span>
          <span className="h-12 w-px bg-border" />
          <span className="omni-vertical-spine tabular-nums">REMOTE WORKBENCH</span>
        </aside>

        {/* Main Left Architectural Plate */}
        <div className="relative flex min-w-0 flex-1 flex-col justify-between p-10 xl:p-14">
          {/* Top Coordinate Header */}
          <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
            <div className="flex items-center gap-3">
              <BrandMark className="size-8 rounded-md" iconClassName="size-4" />
              <div className="min-w-0">
                <div className="studio-display text-sm font-bold tracking-tight text-foreground">
                  Codex Omni
                </div>
                <div className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
                  DUAL-RUNTIME ENGINEERING STATION
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase tabular-nums">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full"
                style={{ backgroundColor: "var(--live-accent)" }}
              />
              <span>READY // LOCAL &amp; HTTPS</span>
            </div>
          </div>

          {/* Monumental Industrial Display Masthead + Interactive Signal Bus */}
          <div className="my-auto py-8">
            <p className="font-mono text-[10.5px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
              00 // DIRECT WORKSPACE CONTROL
            </p>
            <h1 className="studio-display mt-3.5 max-w-xl text-[clamp(2rem,3.3vw,3.15rem)] leading-[1.08] font-bold tracking-[-0.035em] text-foreground [text-wrap:balance]">
              <FracturedWord text="代码、终端与实时推理，" />
              <br />
              <span className="text-muted-foreground">收拢于同一张精密工作台。</span>
            </h1>

            {/* Playable Interactive Architecture Spec Matrix */}
            <div className="mt-9 border border-border bg-card">
              {/* Interactive Stage Selector Bar */}
              <div
                role="tablist"
                aria-label="架构链路检视"
                className="grid grid-cols-4 divide-x divide-border border-b border-border bg-muted/40"
              >
                {SPEC_STAGES.map((stage) => {
                  const selected = stage.id === activeStage;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => {
                        setActiveStage(stage.id);
                        playDetentClick();
                      }}
                      className={`group flex flex-col items-start gap-1 px-3 py-2.5 text-left transition-colors ${
                        selected
                          ? "bg-card text-foreground"
                          : "text-muted-foreground hover:bg-card/60 hover:text-foreground"
                      }`}
                    >
                      <span className="flex w-full items-center justify-between font-mono text-[10px] tabular-nums">
                        <span>{stage.index}</span>
                        <span
                          aria-hidden="true"
                          className="size-1.5 rounded-[1px]"
                          style={{
                            backgroundColor: selected ? "var(--live-accent)" : "transparent",
                            border: selected ? "none" : "1px solid var(--border)"
                          }}
                        />
                      </span>
                      <span className="truncate font-mono text-[10px] font-semibold tracking-[0.06em] uppercase">
                        {stage.code}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Live SVG Orthogonal Signal Routing Schematic */}
              <div className="border-b border-border/80 bg-[var(--studio-canvas)]/70 px-4 py-3.5">
                <svg
                  viewBox="0 0 480 48"
                  className="h-11 w-full"
                  role="img"
                  aria-label="运行链路节点拓扑"
                >
                  <line
                    x1="28"
                    y1="24"
                    x2="452"
                    y2="24"
                    stroke="var(--border)"
                    strokeWidth="1"
                  />
                  <line
                    x1="28"
                    y1="24"
                    x2={28 + activeStageIndex * 141}
                    y2="24"
                    stroke="var(--live-accent)"
                    strokeWidth="2"
                  />
                  {SPEC_STAGES.map((stage, idx) => {
                    const cx = 28 + idx * 141;
                    const active = idx === activeStageIndex;
                    const passed = idx <= activeStageIndex;
                    return (
                      <g key={stage.id}>
                        <rect
                          x={cx - 6}
                          y={18}
                          width="12"
                          height="12"
                          rx="1.5"
                          fill={active ? "var(--live-accent)" : "var(--card)"}
                          stroke={passed ? "var(--live-accent)" : "var(--border)"}
                          strokeWidth={active ? "1.5" : "1"}
                        />
                        <text
                          x={cx}
                          y={44}
                          textAnchor="middle"
                          fill={active ? "var(--foreground)" : "var(--muted-foreground)"}
                          fontSize="8.5"
                          fontFamily="var(--font-mono), monospace"
                          fontWeight={active ? "700" : "500"}
                        >
                          {stage.index}·{stage.code.split(" ")[0]}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Live Spec Readout Panel */}
              <div className="space-y-2.5 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="studio-display text-sm font-semibold text-foreground">
                    {currentSpec.title}
                  </span>
                  <span
                    className="shrink-0 border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-[0.12em] uppercase"
                    style={{
                      borderColor: "var(--live-accent-border)",
                      backgroundColor: "var(--live-accent-soft)",
                      color: "var(--live-accent)"
                    }}
                  >
                    {currentSpec.metric}
                  </span>
                </div>
                <p className="text-xs leading-[1.7] text-muted-foreground">{currentSpec.detail}</p>
                <div className="flex items-center justify-between border-t border-border/70 pt-2.5 font-mono text-[10.5px] text-muted-foreground">
                  <span className="truncate text-foreground/80">{currentSpec.busPath}</span>
                  <span className="hidden shrink-0 text-[10px] opacity-75 xl:inline">
                    按 1–4 切换检视
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Coordinate Colophon Strip */}
          <div className="flex items-center justify-between gap-4 border-t border-border pt-4 font-mono text-[10.5px] text-muted-foreground tabular-nums">
            <span>{clockLabel}</span>
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={soundOn}
              className="inline-flex h-7 items-center gap-1.5 border border-border bg-card px-2.5 text-[10px] font-medium tracking-[0.08em] text-foreground uppercase transition-colors hover:border-foreground/40"
            >
              {soundOn ? <Volume2 className="size-3" /> : <VolumeX className="size-3 opacity-60" />}
              <span>SOUND: {soundOn ? "ON" : "OFF"}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Right 50%: Pure Gallery Access Plane */}
      <section className="relative flex min-h-0 w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain [touch-action:pan-y] bg-background px-6 pb-8 pt-6 sm:px-12 lg:py-10">
        <div className="absolute right-4 top-4 z-10 flex items-center gap-1.5 sm:right-6 sm:top-6">
          <ThemeSwitch />
        </div>

        <div className="mx-auto my-auto w-full max-w-[24rem] py-2">
          {/* Mobile Compact Architectural Brand Mark */}
          <div className="mb-7 flex items-center gap-3 border-b border-border pb-4 lg:hidden">
            <BrandMark className="size-9 rounded-md" iconClassName="size-4" />
            <div className="min-w-0">
              <div className="studio-display text-sm font-bold tracking-tight">Codex Omni</div>
              <div className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
                REMOTE ENGINEERING STATION
              </div>
            </div>
          </div>

          <div className="border-b border-border pb-5">
            <p className="font-mono text-[10.5px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
              {isSetup ? "01 // INITIALIZATION" : "01 // ACCESS GATE"}
            </p>
            <h2 className="studio-display mt-2 text-2xl font-bold tracking-[-0.025em] text-foreground sm:text-[1.85rem]">
              {isSetup ? "创建管理员" : "进入工作台"}
            </h2>
            <p className="mt-1.5 text-xs leading-[1.7] text-muted-foreground sm:text-[13px]">
              {isSetup
                ? "配置初始管理员凭证后，即可从本机、局域网或 HTTPS 接管远程工程。"
                : "输入管理员凭证，立即接入本地代码仓库与活跃会话流。"}
            </p>
          </div>

          <form
            className="mt-6 flex flex-col gap-4"
            method="post"
            onSubmit={submit}
          >
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="username" className="text-xs font-medium text-foreground">
                  账户
                </Label>
                <span className="font-mono text-[10px] text-muted-foreground">01 / ID</span>
              </div>
              <Input
                id="username"
                name="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                onFocus={handleMobileInputFocus}
                autoComplete="username"
                placeholder={isSetup ? "admin" : "输入账户名"}
                className="h-11 rounded-md border-border bg-card px-3 text-base shadow-none focus-visible:border-foreground focus-visible:ring-0 sm:h-10 sm:text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-xs font-medium text-foreground">
                  密码
                </Label>
                <span className="font-mono text-[10px] text-muted-foreground">02 / KEY</span>
              </div>
              <Input
                id="password"
                type="password"
                name="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                onFocus={handleMobileInputFocus}
                autoComplete={isSetup ? "new-password" : "current-password"}
                placeholder={isSetup ? "至少 8 位字符" : "输入登录密码"}
                className="h-11 rounded-md border-border bg-card px-3 text-base shadow-none focus-visible:border-foreground focus-visible:ring-0 sm:h-10 sm:text-sm"
              />
            </div>

            {isSetup && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <Label
                    htmlFor="confirmPassword"
                    className="text-xs font-medium text-foreground"
                  >
                    确认密码
                  </Label>
                  <span className="font-mono text-[10px] text-muted-foreground">03 / VERIFY</span>
                </div>
                <Input
                  id="confirmPassword"
                  type="password"
                  name="confirmPassword"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  onFocus={handleMobileInputFocus}
                  autoComplete="new-password"
                  placeholder="再次输入密码"
                  className="h-11 rounded-md border-border bg-card px-3 text-base shadow-none focus-visible:border-foreground focus-visible:ring-0 sm:h-10 sm:text-sm"
                />
              </div>
            )}

            {error ? (
              <p
                role="alert"
                className="border-l-2 border-destructive bg-destructive/8 px-3 py-2 text-xs text-destructive"
              >
                {error}
              </p>
            ) : null}

            <Button
              className="mt-2 h-11 w-full justify-between rounded-md bg-foreground px-4 text-sm font-medium text-background transition-all hover:opacity-90 active:scale-[0.99] sm:h-10"
              disabled={busy}
            >
              <span className="inline-flex items-center gap-2">
                {busy ? <Loader2 className="size-4 animate-spin" /> : null}
                <span>{isSetup ? "创建并登录" : "登录"}</span>
              </span>
              {!busy ? <ArrowRight className="size-4" /> : null}
            </Button>
          </form>

          <div className="mt-8 flex items-center justify-between border-t border-border/70 pt-4 font-mono text-[10px] text-muted-foreground">
            <span>HTTPONLY SESSION · CSRF</span>
            <span className="tabular-nums">LOCAL / LAN / HTTPS</span>
          </div>
        </div>
      </section>
    </main>
  );
}
