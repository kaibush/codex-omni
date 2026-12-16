import type { DesktopStatus, HostInfo, Project, RecentRun } from "@/types";

export type ThemeHomeViewProps = {
  greeting: string;
  projects: Project[];
  projectsPending: boolean;
  sessions: RecentRun[];
  runningSessions: RecentRun[];
  sessionsPending: boolean;
  host?: HostInfo | undefined;
  desktopStatus?: DesktopStatus | undefined;
  activeRunsCount: number;
  providersCount: number;
  onOpenPalette?: (() => void) | undefined;
  onOpenRunningCenter?: (() => void) | undefined;
  onOpenProviders?: (() => void) | undefined;
  onOpenDesktop?: (() => void) | undefined;
  onOpenSettings?: (() => void) | undefined;
  onOpenProject: (id: string) => void;
  onOpenSession: (session: RecentRun) => void;
  onNewProject: () => void;
};
