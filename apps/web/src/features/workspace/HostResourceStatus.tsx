import { lazy, Suspense } from "react";
import { useLocalRenderMode, useReducedMotion } from "@/themes/local-render-mode";
import { Cpu, HardDrive, MemoryStick } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { cn, formatDataSize } from "@/lib/utils";
import type { HostInfo } from "@/types";

function usageTone(usage: number): string {
  if (usage >= 92) return "text-red-600 dark:text-red-400";
  if (usage >= 80) return "text-amber-600 dark:text-amber-400";
  return "";
}

const NumberFlow = lazy(() => import("@number-flow/react"));

function UsagePercent({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const { mode, isSoftwareGpu } = useLocalRenderMode();
  const animate = !reduced && (mode === "dynamic" || (mode === "auto" && !isSoftwareGpu));
  const label = value + "%";
  return (
    <strong
      className={cn(
        "inline-block w-[4ch] text-right font-semibold text-foreground",
        usageTone(value)
      )}
    >
      {animate ? (
        <Suspense fallback={label}>
          <span className="sr-only">{label}</span>
          <NumberFlow value={value} suffix="%" aria-hidden="true" />
        </Suspense>
      ) : (
        label
      )}
    </strong>
  );
}

const RESOURCE_INDICATORS = [
  { id: "cpu", label: "CPU", shortLabel: "CPU", icon: Cpu },
  { id: "memory", label: "内存", shortLabel: "MEM", icon: MemoryStick },
  { id: "storage", label: "硬盘", shortLabel: "DISK", icon: HardDrive }
] as const;

type ResourceId = (typeof RESOURCE_INDICATORS)[number]["id"];

export function HostResourceIndicators({
  usage,
  details,
  showLabels = false
}: {
  usage: Record<ResourceId, number>;
  details?: Partial<Record<ResourceId, string>>;
  showLabels?: boolean;
}) {
  return (
    <>
      {RESOURCE_INDICATORS.map(({ id, label, shortLabel, icon: Icon }) => {
        const description = `${label} ${usage[id]}%${details?.[id] ? ` · ${details[id]}` : ""}`;
        return (
          <span
            key={id}
            className={cn("inline-flex shrink-0 items-center gap-1", usageTone(usage[id]))}
            title={description}
            aria-label={description}
          >
            <Icon className="size-3 shrink-0 opacity-75" aria-hidden="true" />
            {showLabels ? <span className="opacity-70">{shortLabel}</span> : null}
            <span>{usage[id]}%</span>
          </span>
        );
      })}
    </>
  );
}

function summarizeSeries(values: number[], fallback: number) {
  const series = values.length ? values : [fallback];
  let max = series[0] ?? fallback;
  let sum = 0;
  for (const value of series) {
    if (value > max) max = value;
    sum += value;
  }
  return {
    peak: Math.round(max),
    avg: Math.round(sum / series.length)
  };
}

function Sparkline({ values, label }: { values: number[]; label: string }) {
  const width = 228;
  const height = 34;
  const padY = 3;
  const points = values.length >= 2 ? values : [values[0] ?? 0, values[0] ?? 0];
  const stepX = width / Math.max(1, points.length - 1);
  const coords = points.map((raw, index) => {
    const clamped = Math.max(0, Math.min(100, raw));
    const x = Number((index * stepX).toFixed(1));
    const y = Number((height - padY - (clamped / 100) * (height - padY * 2)).toFixed(1));
    return { x, y };
  });
  const linePath = coords
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`)
    .join(" ");
  const areaPath = `${linePath} L${width},${height} L0,${height} Z`;
  const last = coords.at(-1)!;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-[34px] w-full overflow-visible"
      role="img"
      aria-label={`${label}最近波动趋势`}
    >
      <line
        x1={0}
        x2={width}
        y1={height / 2}
        y2={height / 2}
        stroke="currentColor"
        strokeOpacity="0.1"
        strokeDasharray="2 3"
      />
      <path d={areaPath} fill="currentColor" fillOpacity="0.08" />
      <path
        d={linePath}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity="0.82"
      />
      <circle cx={last.x} cy={last.y} r="2.2" fill="currentColor" />
    </svg>
  );
}

export function HostResourceStatus({
  host,
  className,
  showLabels = false
}: {
  host?: HostInfo | undefined;
  className?: string;
  showLabels?: boolean;
}) {
  if (!host) return null;
  const history = host.history ?? [];
  const cpuSeries = history.map((sample) => sample.cpu);
  const memSeries = history.map((sample) => sample.memory);
  const cpuStats = summarizeSeries(cpuSeries, host.cpu.usage);
  const memStats = summarizeSeries(memSeries, host.memory.usage);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex h-7 shrink-0 flex-nowrap items-center gap-2 font-mono text-[10.5px] text-muted-foreground tabular-nums transition-colors hover:text-foreground sm:gap-2.5 sm:text-[11px]",
            className
          )}
          aria-label="主机资源实时状态，点击查看波动曲线"
          title="点击查看实时波动曲线"
        >
          <HostResourceIndicators
            usage={{ cpu: host.cpu.usage, memory: host.memory.usage, storage: host.storage.usage }}
            details={{
              cpu: `${host.cpu.cores} 核 · 实时推送 · ${host.cpu.model}`,
              memory: `${formatDataSize(host.memory.used, true)} / ${formatDataSize(host.memory.total, true)}`,
              storage: `${formatDataSize(host.storage.used, true)} / ${formatDataSize(host.storage.total, true)}`
            }}
            showLabels={showLabels}
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 rounded-2xl p-3.5 shadow-lg">
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-border/70 pb-2">
            <span className="text-xs font-semibold text-foreground">主机实时监控</span>
            <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
              {history.length > 1 ? `最近 ${history.length} 个点 · 2s` : "实时推送"}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                <Cpu className="size-3.5 text-muted-foreground" />
                CPU
              </span>
              <span className="font-mono text-xs tabular-nums">
                <UsagePercent value={host.cpu.usage} />
                <span className="ml-2 text-[10px] text-muted-foreground">
                  峰值 {cpuStats.peak}% · 均值 {cpuStats.avg}%
                </span>
              </span>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/30 px-2.5 py-2 text-foreground">
              <Sparkline values={cpuSeries.length ? cpuSeries : [host.cpu.usage]} label="CPU" />
            </div>
            <p className="flex items-center justify-between font-mono text-[10px] text-muted-foreground tabular-nums">
              <span>{host.cpu.cores} 核</span>
              <span>
                Load {host.cpu.load1.toFixed(2)} / {host.cpu.load5.toFixed(2)} /{" "}
                {host.cpu.load15.toFixed(2)}
              </span>
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                <MemoryStick className="size-3.5 text-muted-foreground" />
                内存
              </span>
              <span className="font-mono text-xs tabular-nums">
                <UsagePercent value={host.memory.usage} />
                <span className="ml-2 text-[10px] text-muted-foreground">
                  {formatDataSize(host.memory.used, true)} /{" "}
                  {formatDataSize(host.memory.total, true)}
                </span>
              </span>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/30 px-2.5 py-2 text-foreground">
              <Sparkline values={memSeries.length ? memSeries : [host.memory.usage]} label="内存" />
            </div>
            <p className="flex items-center justify-between font-mono text-[10px] text-muted-foreground tabular-nums">
              <span>可用 {formatDataSize(host.memory.free, true)}</span>
              <span>峰值 {memStats.peak}%</span>
            </p>
          </div>

          <div className="space-y-1.5 border-t border-border/70 pt-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                <HardDrive className="size-3.5 text-muted-foreground" />
                硬盘
              </span>
              <span className="font-mono text-xs tabular-nums">
                <UsagePercent value={host.storage.usage} />
                <span className="ml-2 text-[10px] text-muted-foreground">
                  余 {formatDataSize(host.storage.free, true)} /{" "}
                  {formatDataSize(host.storage.total, true)}
                </span>
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-foreground/70 motion-safe:transition-[width] motion-safe:duration-300"
                style={{ width: `${Math.max(0, Math.min(100, host.storage.usage))}%` }}
              />
            </div>
          </div>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
