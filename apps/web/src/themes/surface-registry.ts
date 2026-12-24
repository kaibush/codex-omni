import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { ThemeHomeViewProps } from "./home-types";
import type {
  ThemeEmptyProjectStageProps,
  ThemeEmptySessionStageProps
} from "./KineticDraftEmptyStage";
import type { UiEmptyStageStyle, UiHomeStyle, UiLoginStyle } from "./registry";

export type ThemeLoginViewProps = {
  onLogin: () => void;
};

export type ThemeWorkbenchStatusOrbProps = {
  isRunning: boolean;
};

type AnyComponent<P> = ComponentType<P> | LazyExoticComponent<ComponentType<P>>;

/**
 * Decoupled Full-Frontend Theme Surface Registry (Theme Engine SDK v2).
 *
 * Core application views (`WorkspaceHome`, `Login`, `WorkspaceTimeline`, `LiveWorkbench`)
 * query this registry instead of hardcoding theme IDs or giant `if/else` chains:
 * - Default `"studio"` surfaces return `null` so the native `studio` experience
 *   renders 100% untouched with zero coupling.
 * - Any built-in theme OR runtime TypeScript / JSON theme plugin can switch or
 *   register custom Login, Home, Empty Project, Empty Session, and Workbench Orb surfaces.
 */
const HOME_SURFACES = new Map<string, AnyComponent<ThemeHomeViewProps>>();
const LOGIN_SURFACES = new Map<string, AnyComponent<ThemeLoginViewProps>>();
const EMPTY_PROJECT_SURFACES = new Map<string, AnyComponent<ThemeEmptyProjectStageProps>>();
const EMPTY_SESSION_SURFACES = new Map<string, AnyComponent<ThemeEmptySessionStageProps>>();
const WORKBENCH_STATUS_ORBS = new Map<string, AnyComponent<ThemeWorkbenchStatusOrbProps>>();

export function registerHomeSurface(
  id: UiHomeStyle,
  component: AnyComponent<ThemeHomeViewProps>
): void {
  HOME_SURFACES.set(id, component);
}

export function registerLoginSurface(
  id: UiLoginStyle,
  component: AnyComponent<ThemeLoginViewProps>
): void {
  LOGIN_SURFACES.set(id, component);
}

export function registerEmptyProjectSurface(
  id: UiEmptyStageStyle,
  component: AnyComponent<ThemeEmptyProjectStageProps>
): void {
  EMPTY_PROJECT_SURFACES.set(id, component);
}

export function registerEmptySessionSurface(
  id: UiEmptyStageStyle,
  component: AnyComponent<ThemeEmptySessionStageProps>
): void {
  EMPTY_SESSION_SURFACES.set(id, component);
}

export function registerWorkbenchStatusOrb(
  themeId: string,
  component: AnyComponent<ThemeWorkbenchStatusOrbProps>
): void {
  WORKBENCH_STATUS_ORBS.set(themeId, component);
}

export function resolveWorkbenchStatusOrb(
  themeId: string | undefined
): AnyComponent<ThemeWorkbenchStatusOrbProps> | null {
  if (!themeId || themeId === "studio") return null;
  return WORKBENCH_STATUS_ORBS.get(themeId) ?? null;
}

export function resolveHomeSurface(
  style: UiHomeStyle | undefined
): AnyComponent<ThemeHomeViewProps> | null {
  if (!style || style === "studio") return null;
  return HOME_SURFACES.get(style) ?? HOME_SURFACES.get("cosmos") ?? null;
}

export function resolveLoginSurface(
  style: UiLoginStyle | undefined
): AnyComponent<ThemeLoginViewProps> | null {
  if (!style || style === "studio") return null;
  return LOGIN_SURFACES.get(style) ?? null;
}

export function resolveEmptyProjectSurface(
  style: UiEmptyStageStyle | undefined
): AnyComponent<ThemeEmptyProjectStageProps> | null {
  if (!style || style === "studio") return null;
  return EMPTY_PROJECT_SURFACES.get(style) ?? null;
}

export function resolveEmptySessionSurface(
  style: UiEmptyStageStyle | undefined
): AnyComponent<ThemeEmptySessionStageProps> | null {
  if (!style || style === "studio") return null;
  return EMPTY_SESSION_SURFACES.get(style) ?? null;
}

export function listRegisteredSurfaceIds(): {
  home: string[];
  login: string[];
  emptyStage: string[];
} {
  return {
    home: ["studio", ...Array.from(HOME_SURFACES.keys())],
    login: ["studio", ...Array.from(LOGIN_SURFACES.keys())],
    emptyStage: ["studio", ...Array.from(EMPTY_PROJECT_SURFACES.keys())]
  };
}

// ---------------------------------------------------------------------------
// Built-in Lazy Surface Registrations (Code-Split, Zero Impact on Initial Studio Bundle)
// ---------------------------------------------------------------------------
registerHomeSurface(
  "aurora",
  lazy(() => import("./AuroraHome").then((m) => ({ default: m.AuroraHome })))
);
registerHomeSurface(
  "cyber",
  lazy(() => import("./CyberHudHome").then((m) => ({ default: m.CyberHudHome })))
);
registerHomeSurface(
  "zen",
  lazy(() => import("./ZenPaperHome").then((m) => ({ default: m.ZenPaperHome })))
);
registerHomeSurface(
  "dock",
  lazy(() => import("./DockOsHome").then((m) => ({ default: m.DockOsHome })))
);
registerHomeSurface(
  "topbar",
  lazy(() => import("./TopbarHome").then((m) => ({ default: m.TopbarHome })))
);
registerHomeSurface(
  "bento",
  lazy(() => import("./BentoCockpitHome").then((m) => ({ default: m.BentoCockpitHome })))
);
registerHomeSurface(
  "brutalist",
  lazy(() => import("./BrutalistPosterHome").then((m) => ({ default: m.BrutalistPosterHome })))
);
registerHomeSurface(
  "cosmos",
  lazy(() => import("./CosmosCommandHome").then((m) => ({ default: m.CosmosCommandHome })))
);
registerHomeSurface(
  "terminal-os",
  lazy(() => import("./TerminalOsHome").then((m) => ({ default: m.TerminalOsHome })))
);
registerHomeSurface(
  "canvas-spatial",
  lazy(() => import("./SpatialCanvasHome").then((m) => ({ default: m.SpatialCanvasHome })))
);
registerHomeSurface(
  "gallery-magazine",
  lazy(() => import("./GalleryMagazineHome").then((m) => ({ default: m.GalleryMagazineHome })))
);
registerHomeSurface(
  "atelier-noir",
  lazy(() => import("./AtelierNoirHome").then((m) => ({ default: m.AtelierNoirHome })))
);
registerHomeSurface(
  "kyoto-editorial",
  lazy(() => import("./KyotoEditorialHome").then((m) => ({ default: m.KyotoEditorialHome })))
);
registerHomeSurface(
  "optical-prism",
  lazy(() => import("./OpticalPrismHome").then((m) => ({ default: m.OpticalPrismHome })))
);
registerHomeSurface(
  "monolith-lens",
  lazy(() => import("./MonolithLensHome").then((m) => ({ default: m.MonolithLensHome })))
);
registerHomeSurface(
  "chrono-studio",
  lazy(() => import("./ChronoStudioHome").then((m) => ({ default: m.ChronoStudioHome })))
);
registerHomeSurface(
  "kinetic-draft",
  lazy(() => import("./KineticDraftHome").then((m) => ({ default: m.KineticDraftHome })))
);

// Bespoke Login Surface
registerLoginSurface(
  "kinetic-atelier",
  lazy(() => import("./KineticDraftLogin").then((m) => ({ default: m.KineticDraftLogin })))
);

// Bespoke Empty Project & Empty Session Launchpad Surfaces
registerEmptyProjectSurface(
  "kinetic-atelier",
  lazy(() =>
    import("./KineticDraftEmptyStage").then((m) => ({
      default: m.KineticDraftEmptyProjectStage
    }))
  )
);
registerEmptySessionSurface(
  "kinetic-atelier",
  lazy(() =>
    import("./KineticDraftEmptyStage").then((m) => ({
      default: m.KineticDraftEmptySessionStage
    }))
  )
);

// Bespoke LiveWorkbench Status Orb Widget (Zero text occlusion in active conversations)
registerWorkbenchStatusOrb(
  "chrono-studio",
  lazy(() => import("./ChronoMiniDial").then((m) => ({ default: m.ChronoMiniDial })))
);
