import { useEffect, useState, type FormEvent } from "react";
import {
  Brain,
  Check,
  FolderOpen,
  KeyRound,
  Loader2,
  Sparkles,
  TerminalSquare
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { api, setCsrf } from "@/lib/api";
import { syncVisoraUser } from "@/lib/visora";
import { DEFAULT_DOCUMENT_TITLE, useDocumentTitle } from "@/lib/document-title";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ThemeSwitch } from "@/components/theme-switch";
import {
  AuroraGridBackdrop,
  BorderBeam,
  SplitTextReveal,
  SpotlightCard
} from "@/components/ui/motion-primitives";

const highlights = [
  {
    icon: Sparkles,
    title: "实时流式思考与输出",
    text: "Codex 与 Claude Code 双引擎流式呈现思考链、代码与工具执行"
  },
  {
    icon: FolderOpen,
    title: "远程工程一体化",
    text: "对话、文件编辑、全项目检索与 Git Diff 在同一工作台完成"
  },
  {
    icon: KeyRound,
    title: "会话级配置隔离",
    text: "供应商、模型、思考等级与运行权限按会话持久保存"
  }
];

const HERO_WAVE_DELAYS = [0, 80, 160, 80, 160, 240, 160, 240, 320];

export function Login({ onLogin }: { onLogin: () => void }) {
  useDocumentTitle(DEFAULT_DOCUMENT_TITLE);
  const [mode, setMode] = useState<"loading" | "setup" | "login">("loading");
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
      <main className="grid min-h-svh place-items-center bg-muted/30 text-sm text-muted-foreground">
        <Loader2 className="size-6 animate-spin" />
      </main>
    );
  }

  const isSetup = mode === "setup";
  return (
    <main className="grid min-h-svh bg-background lg:grid-cols-[minmax(25rem,.95fr)_minmax(30rem,1.05fr)]">
      <section className="relative hidden overflow-hidden border-r border-white/10 bg-[oklch(0.145_0.014_260)] p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-14">
        <AuroraGridBackdrop tone="hero" />
        <div className="relative z-[1] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandMark className="size-10 rounded-xl shadow-lg shadow-primary/25" iconClassName="size-5" />
            <div>
              <div className="font-semibold tracking-tight">Codex Omni</div>
              <div className="text-xs text-zinc-400">远程工程工作台</div>
            </div>
          </div>
          <span className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-medium text-zinc-300 backdrop-blur-sm">
            <TerminalSquare className="size-3.5 text-primary" />
            Codex · Claude Code
          </span>
        </div>

        <div className="relative z-[1] my-auto max-w-xl py-8">
          <p className="text-xs font-medium tracking-[0.2em] text-primary uppercase">
            Remote coding workspace
          </p>
          <h1 className="mt-4 text-3xl leading-[1.2] font-semibold tracking-tight text-white xl:text-[2.5rem]">
            <SplitTextReveal
              text="把项目、会话和实时思考过程放在一个清晰的工作台。"
              delayStepMs={16}
            />
          </h1>

          <div className="mt-7 grid gap-2.5">
            {highlights.map(({ icon: Icon, title, text }) => (
              <SpotlightCard
                key={title}
                spotlightColor="oklch(0.68 0.16 248 / 0.2)"
                className="rounded-xl border border-white/10 bg-white/[0.035] px-4 py-3 backdrop-blur-sm hover:border-white/20 hover:bg-white/[0.06]"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/15 text-primary">
                    <Icon className="size-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-zinc-100">{title}</div>
                    <div className="mt-0.5 text-xs leading-relaxed text-zinc-400">{text}</div>
                  </div>
                </div>
              </SpotlightCard>
            ))}
          </div>

          <div className="relative mt-6 overflow-hidden rounded-xl border border-white/10 bg-black/35 p-4 backdrop-blur-md">
            <BorderBeam duration={6.5} colorFrom="oklch(0.68 0.18 248)" colorTo="oklch(0.74 0.15 190)" />
            <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
              <span className="flex items-center gap-2 font-medium text-zinc-200">
                <span className="omni-dots" aria-hidden="true">
                  {HERO_WAVE_DELAYS.map((delay, idx) => (
                    <span
                      key={idx}
                      className="omni-dot"
                      style={{ animationDelay: `${delay}ms` }}
                    />
                  ))}
                </span>
                <Brain className="size-3.5 text-primary" />
                <span>正在实时思考 · effort: high</span>
              </span>
              <span className="font-mono text-[10px] text-zinc-500">app-server · stream</span>
            </div>
            <div className="mt-2.5 border-l-2 border-primary/50 pl-3 font-mono text-[11px] leading-relaxed text-zinc-400">
              <div>定位构建管线 → 流式输出推理摘要与增量代码补丁…</div>
              <div className="mt-1 text-emerald-400/90">+ stream_reasoning_deltas() · zero blocking</div>
            </div>
          </div>
        </div>

        <div className="relative z-[1] flex items-center gap-2 text-xs text-zinc-400">
          <Check className="size-3.5 text-emerald-400" />
          支持本机、局域网与公网 HTTPS 访问
        </div>
      </section>

      <section className="relative flex items-center justify-center overflow-hidden px-4 py-8 sm:px-8">
        <AuroraGridBackdrop tone="subtle" />
        <div className="absolute right-4 top-4 z-10">
          <ThemeSwitch />
        </div>
        <Card className="relative z-[1] w-full max-w-[27rem] gap-5 overflow-hidden border-border/80 bg-card/95 shadow-xl shadow-black/5 backdrop-blur-md dark:shadow-black/30">
          <BorderBeam duration={7} />
          <CardHeader className="gap-2.5">
            <div className="mb-1 flex items-center gap-3 lg:hidden">
              <BrandMark className="size-10 rounded-xl" iconClassName="size-5" />
              <div>
                <div className="font-semibold">Codex Omni</div>
                <div className="text-xs text-muted-foreground">远程工程工作台</div>
              </div>
            </div>
            <p className="text-xs font-medium tracking-[0.14em] text-primary uppercase">
              {isSetup ? "First-time setup" : "Sign in"}
            </p>
            <CardTitle className="text-2xl tracking-tight">
              {isSetup ? "设置管理员账户" : "登录工作台"}
            </CardTitle>
            <CardDescription>
              {isSetup
                ? "当前还没有账户。设置完成后即可通过本机或公网 IP 访问。"
                : "使用已创建的账户登录远程工程工作台。"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="grid gap-4" method="post" onSubmit={submit}>
              <div className="grid gap-2">
                <Label htmlFor="username">账户</Label>
                <Input
                  id="username"
                  name="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoFocus
                  autoComplete="username"
                  placeholder={isSetup ? "admin" : ""}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="password">密码</Label>
                <Input
                  id="password"
                  type="password"
                  name="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={isSetup ? "new-password" : "current-password"}
                  placeholder={isSetup ? "至少 8 位" : ""}
                />
              </div>
              {isSetup && (
                <div className="grid gap-2">
                  <Label htmlFor="confirmPassword">确认密码</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    name="confirmPassword"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    autoComplete="new-password"
                  />
                </div>
              )}
              {error ? <p className="text-sm text-destructive">{error}</p> : null}
              <Button className="omni-shimmer-btn mt-1 w-full rounded-lg" disabled={busy}>
                {busy && <Loader2 className="size-4 animate-spin" />}
                {isSetup ? "创建并登录" : "登录"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
