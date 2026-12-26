import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Loader2, Sparkles } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { api, setCsrf } from "@/lib/api";
import { syncVisoraUser } from "@/lib/visora";
import { DEFAULT_DOCUMENT_TITLE, useDocumentTitle } from "@/lib/document-title";
import { playDetentClick, playShutterSnap } from "@/lib/tactile-audio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ThemeSwitch } from "@/components/theme-switch";
import { KineticFracturedWord } from "./KineticDraftHome";

const STAGES = [
  {
    id: "engine",
    index: "01",
    label: "双核引擎",
    title: "Codex + Claude Code 无缝同台",
    detail: "按会话独立记忆供应商、模型目录、思考深度与执行沙盒，中途热切换不丢上下文。"
  },
  {
    id: "stream",
    index: "02",
    label: "实时执行轨",
    title: "60fps 增量推理与工具流",
    detail: "运行中自动展开实时命令与文件变更，完成后收拢为优雅摘要，随时逐帧回溯。"
  },
  {
    id: "spatial",
    index: "03",
    label: "全幅画境",
    title: "代码、Git Diff 与原生终端合一",
    detail: "全项目极速检索、块级 Diff 审阅、并排交互式终端与多子代理拓扑协同。"
  }
] as const;

export function KineticDraftLogin({ onLogin }: { onLogin: () => void }) {
  useDocumentTitle(DEFAULT_DOCUMENT_TITLE);
  const [mode, setMode] = useState<"loading" | "setup" | "login">("loading");
  const [activeIdx, setActiveIdx] = useState(0);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ setupRequired: boolean }>("/api/auth/status")
      .then((result) => setMode(result.setupRequired ? "setup" : "login"))
      .catch(() => setMode("login"));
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

  const isSetup = mode === "setup";
  const stage = STAGES[activeIdx] ?? STAGES[0];

  return (
    <main className="relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-background lg:grid lg:min-h-svh lg:grid-cols-[1.08fr_0.92fr]">
      {/* Left Gallery Porcelain / Titanium Optical Stage */}
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-border p-12 lg:flex xl:p-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(90% 75% at 25% 15%, var(--live-accent-soft), transparent 70%)"
          }}
        />

        <div className="relative z-[1] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BrandMark className="size-9 rounded-xl shadow-xs" iconClassName="size-4" />
            <div>
              <div className="studio-display text-sm font-bold tracking-tight text-foreground">
                Codex Omni
              </div>
              <div className="font-mono text-[10.5px] tracking-[0.14em] text-muted-foreground uppercase">
                KINETIC ATELIER EDITION
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/80 px-3 py-1 font-mono text-[10.5px] text-muted-foreground backdrop-blur-md">
            <Sparkles className="size-3 text-[var(--live-accent)]" />
            CODEX · CLAUDE CODE
          </span>
        </div>

        <div className="relative z-[1] my-auto max-w-xl py-8">
          <h1 className="studio-display text-[clamp(2.2rem,3.5vw,3.2rem)] leading-[1.1] font-bold tracking-[-0.038em] text-foreground [text-wrap:balance]">
            <KineticFracturedWord text="让代码、终端与实时思考，" />
            <br />
            <span className="text-muted-foreground">在通透画境中协同演进。</span>
          </h1>

          {/* Interactive 3-Stage Optical Showcase Card */}
          <div className="kinetic-gallery-plate mt-10 overflow-hidden rounded-2xl">
            <div className="grid grid-cols-3 border-b border-border/70 bg-muted/35 p-1">
              {STAGES.map((item, idx) => {
                const active = idx === activeIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveIdx(idx);
                      playDetentClick();
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium transition-all ${
                      active
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span className="font-mono text-[10px] opacity-65">{item.index}</span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="space-y-2 p-5">
              <div className="studio-display text-base font-bold text-foreground">
                {stage.title}
              </div>
              <p className="text-xs leading-[1.75] text-muted-foreground">{stage.detail}</p>
            </div>
          </div>
        </div>

        <div className="relative z-[1] font-mono text-[11px] text-muted-foreground">
          LOCAL · LAN · HTTPS REMOTE WORKSPACE
        </div>
      </section>

      {/* Right Clean Sign-In Surface */}
      <section className="relative flex min-h-0 w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain px-6 pb-8 pt-6 sm:px-10 lg:py-10">
        <div className="absolute right-4 top-4 z-10 sm:right-6 sm:top-6">
          <ThemeSwitch />
        </div>

        <div className="mx-auto my-auto w-full max-w-[23.5rem] py-2">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <BrandMark className="size-9 rounded-xl" iconClassName="size-4" />
            <div>
              <div className="studio-display text-sm font-bold">Codex Omni</div>
              <div className="font-mono text-[10.5px] text-muted-foreground">KINETIC ATELIER</div>
            </div>
          </div>

          <p className="font-mono text-[11px] tracking-[0.18em] text-[var(--live-accent)] uppercase">
            {isSetup ? "INITIAL SETUP" : "SIGN IN"}
          </p>
          <h2 className="studio-display mt-1.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {isSetup ? "创建管理员" : "进入工作台"}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {isSetup
              ? "设置初始管理员账户后，即可通过本机或公网地址访问。"
              : "使用已创建的账户登录远程工程工作台。"}
          </p>

          <form className="mt-7 flex flex-col gap-4" method="post" onSubmit={submit}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="username" className="text-xs font-medium text-muted-foreground">
                账户
              </Label>
              <Input
                id="username"
                name="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                placeholder={isSetup ? "admin" : ""}
                className="h-11 rounded-xl bg-card px-3.5 text-base sm:h-10 sm:text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="password" className="text-xs font-medium text-muted-foreground">
                密码
              </Label>
              <Input
                id="password"
                type="password"
                name="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={isSetup ? "new-password" : "current-password"}
                placeholder={isSetup ? "至少 8 位" : ""}
                className="h-11 rounded-xl bg-card px-3.5 text-base sm:h-10 sm:text-sm"
              />
            </div>
            {isSetup && (
              <div className="flex flex-col gap-1.5">
                <Label
                  htmlFor="confirmPassword"
                  className="text-xs font-medium text-muted-foreground"
                >
                  确认密码
                </Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  name="confirmPassword"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  className="h-11 rounded-xl bg-card px-3.5 text-base sm:h-10 sm:text-sm"
                />
              </div>
            )}
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <Button
              className="mt-2 h-11 w-full rounded-xl shadow-sm hover:opacity-90 sm:h-10"
              style={{
                backgroundColor: "var(--live-accent)",
                color: "var(--live-accent-fg, #ffffff)"
              }}
              disabled={busy}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              <span>{isSetup ? "创建并登录" : "登录"}</span>
              {!busy ? <ArrowRight className="size-4" /> : null}
            </Button>
          </form>
        </div>
      </section>
    </main>
  );
}
