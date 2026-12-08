import { Cpu, HardDrive, MemoryStick } from "lucide-react";
import { cn, formatDataSize } from "@/lib/utils";
import type { HostInfo } from "@/types";

function usageTone(usage: number): string {
  if (usage >= 92) return "text-red-600 dark:text-red-400";
  if (usage >= 80) return "text-amber-600 dark:text-amber-400";
  return "";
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
  const resources = [
    {
      label: "CPU",
      shortLabel: "CPU",
      icon: Cpu,
      usage: host.cpu.usage,
      detail: `${host.cpu.cores} 核平均 · 1 秒采样 · ${host.cpu.model}`
    },
    {
      label: "内存",
      shortLabel: "MEM",
      icon: MemoryStick,
      usage: host.memory.usage,
      detail: `${formatDataSize(host.memory.used, true)} / ${formatDataSize(host.memory.total, true)}`
    },
    {
      label: "硬盘",
      shortLabel: "DISK",
      icon: HardDrive,
      usage: host.storage.usage,
      detail: `${formatDataSize(host.storage.used, true)} / ${formatDataSize(host.storage.total, true)}`
    }
  ];
  return (
    <div
      className={cn(
        "flex h-7 shrink-0 flex-nowrap items-center gap-2 font-mono text-[10.5px] text-muted-foreground tabular-nums sm:gap-2.5 sm:text-[11px]",
        className
      )}
      aria-label="主机资源状态，每 30 秒刷新"
    >
      {resources.map(({ label, shortLabel, icon: Icon, usage, detail }) => (
        <span
          key={label}
          className={cn("inline-flex shrink-0 items-center gap-1", usageTone(usage))}
          title={`${label} ${usage}% · ${detail}`}
          aria-label={`${label} ${usage}% · ${detail}`}
        >
          <Icon className="size-3 shrink-0 opacity-75" aria-hidden="true" />
          {showLabels ? <span className="opacity-70">{shortLabel}</span> : null}
          <span>{usage}%</span>
        </span>
      ))}
    </div>
  );
}
