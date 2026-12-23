import { Suspense, useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Check, FolderOpen, KeyRound, Loader2, TerminalSquare } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { useTheme } from "@/context/theme-provider";
import { resolveLoginSurface } from "@/themes/surface-registry";
import { api, setCsrf } from "@/lib/api";
import { syncVisoraUser } from "@/lib/visora";
import { DEFAULT_DOCUMENT_TITLE, useDocumentTitle } from "@/lib/document-title";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ThemeSwitch } from "@/components/theme-switch";
import { KokonutWaveText, SplitTextReveal } from "@/components/ui/motion-primitives";

const highlights = [
  {
    index: "01",
    icon: TerminalSquare,
    title: "实时流式思考与执行轨",
    text: "Codex 与 Claude Code 双引擎逐帧呈现推理链、命令输出与文件 Diff"
  },
  {
    index: "02",
    icon: FolderOpen,
    title: "远程工程一体化",
    text: "代码阅读、全项目检索、Git 变更与交互式终端在统一画布完成"
  },
  {
    index: "03",
    icon: KeyRound,
    title: "会话级隔离配置",
    text: "供应商、模型目录、思考强度与执行权限按会话持久管理"
  }
];

export function Login({ onLogin }: { onLogin: () => void }) {
  const { resolvedLayout } = useTheme();
  const ThemedLogin = resolveLoginSurface(resolvedLayout.loginStyle);
  if (ThemedLogin) {
    return (
      <Suspense fallback={<div className="min-h-svh bg-background" />}>
        <ThemedLogin onLogin={onLogin} />
      </Suspense>
    );
  }
  return <DefaultLogin onLogin={onLogin} />;
}

function DefaultLogin({ onLogin }: { onLogin: () => void }) {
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
  return (
    <main className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-background lg:grid lg:min-h-svh lg:grid-cols-[1.08fr_0.92fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-white/10 bg-[#0a0a0c] p-12 text-zinc-100 lg:flex xl:p-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.22) 1px, transparent 0)",
            backgroundSize: "28px 28px"
          }}
        />
        <div className="relative z-[1] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BrandMark className="size-9 rounded-lg" iconClassName="size-4" />
            <div>
              <div className="studio-display text-sm font-semibold tracking-tight text-white">
                Codex Omni
              </div>
              <div className="font-mono text-[11px] text-zinc-500">REMOTE ENGINEERING STUDIO</div>
            </div>
          </div>
          <span className="font-mono text-[11px] tracking-[0.14em] text-zinc-500 uppercase">
            CODEX · CLAUDE CODE
          </span>
        </div>

        <div className="relative z-[1] my-auto max-w-xl py-10">
          <p className="font-mono text-[11px] tracking-[0.2em] text-zinc-500 uppercase">
            WORKSPACE / V0.1
          </p>
          <h1 className="studio-display mt-4 text-4xl leading-[1.14] font-semibold tracking-tight text-white xl:text-[2.95rem]">
            <SplitTextReveal text="把代码、终端与实时思考放进同一张干净画布。" delayStepMs={15} />
          </h1>

          <div className="mt-10 divide-y divide-white/10 border-y border-white/10">
            {highlights.map(({ index, icon: Icon, title, text }) => (
              <div key={title} className="flex items-start gap-4 py-4">
                <span className="mt-0.5 font-mono text-[11px] text-zinc-500">{index}</span>
                <Icon className="mt-0.5 size-4 shrink-0 text-zinc-300" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-white">{title}</div>
                  <div className="mt-0.5 text-xs leading-relaxed text-zinc-400">{text}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-8 border-l border-zinc-700 pl-4 font-mono text-xs text-zinc-400">
            <div className="flex items-center gap-2 text-zinc-200">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              <KokonutWaveText text="正在流式输出推理与增量补丁…" />
            </div>
            <div className="mt-1.5 text-zinc-500">
              ✓ app-server stdio · 60fps rAF stream · zero blocking
            </div>
          </div>
        </div>

        <div className="relative z-[1] flex items-center gap-2 font-mono text-[11px] text-zinc-500">
          <Check className="size-3.5 text-zinc-300" />
          支持本机、局域网与公网 HTTPS 访问
        </div>
      </section>

      <section className="relative flex min-h-0 w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain [touch-action:pan-y] bg-background px-6 pb-8 pt-6 sm:px-10 lg:py-10">
        <div className="absolute right-4 top-4 z-10 sm:right-5 sm:top-5">
          <ThemeSwitch />
        </div>
        <div className="mx-auto my-auto w-full max-w-[23rem] py-2">
          <div className="mb-5 flex items-center gap-3 sm:mb-8 lg:hidden">
            <BrandMark className="size-9 rounded-lg" iconClassName="size-4" />
            <div>
              <div className="studio-display text-sm font-semibold">Codex Omni</div>
              <div className="font-mono text-[11px] text-muted-foreground">REMOTE STUDIO</div>
            </div>
          </div>
          <p className="font-mono text-[11px] tracking-[0.18em] text-muted-foreground uppercase">
            {isSetup ? "FIRST-TIME SETUP" : "SIGN IN"}
          </p>
          <h2 className="studio-display mt-1.5 text-2xl font-semibold tracking-tight text-foreground sm:mt-2 sm:text-3xl">
            {isSetup ? "创建管理员" : "进入工作台"}
          </h2>
          <p className="mt-1.5 text-xs text-muted-foreground sm:mt-2 sm:text-sm">
            {isSetup
              ? "设置初始管理员账户后，即可通过本机或公网地址访问。"
              : "使用已创建的账户登录远程工程工作台。"}
          </p>

          <form className="mt-5 flex flex-col gap-3.5 sm:mt-8 sm:gap-4" method="post" onSubmit={submit}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="username" className="text-xs font-medium text-muted-foreground">
                账户
              </Label>
              <Input
                id="username"
                name="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                onFocus={handleMobileInputFocus}
                autoComplete="username"
                placeholder={isSetup ? "admin" : ""}
                className="h-11 rounded-xl bg-muted/40 px-3.5 text-base sm:h-10 sm:text-sm"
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
                onFocus={handleMobileInputFocus}
                autoComplete={isSetup ? "new-password" : "current-password"}
                placeholder={isSetup ? "至少 8 位" : ""}
                className="h-11 rounded-xl bg-muted/40 px-3.5 text-base sm:h-10 sm:text-sm"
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
                  onFocus={handleMobileInputFocus}
                  autoComplete="new-password"
                  className="h-11 rounded-xl bg-muted/40 px-3.5 text-base sm:h-10 sm:text-sm"
                />
              </div>
            )}
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <Button
              className="mt-2 h-11 w-full rounded-xl bg-foreground text-background hover:bg-foreground/90 sm:h-10"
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
