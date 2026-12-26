/**
 * Universal UI Region, Wrapper & Multi-Item Slot Registry (`RegionRegistry`).
 *
 * Powers the "Everything in the UI is Pluggable" guarantee:
 * - Every major part of Codex Omni (`app.shell`, `app.login`, `shell.sidebar`,
 *   `shell.header`, `shell.statusbar`, `shell.stage`, `shell.composer`,
 *   `shell.mobileComposer`, `shell.workbench`, `shell.backdrop`, `chat.timeline`,
 *   `chat.eventCard`, `chat.execRail`, `chat.codeBlock`, `settings.page`) is a Region.
 * - Any plugin can:
 *   1. `contribute` items to a multi-item slot (e.g. Statusbar widgets, Workbench Tabs,
 *      Context Menu actions, Header pills, Sidebar sections, Slash commands).
 *   2. `wrap` an existing Region in an onion decorator (e.g. add an auto-hide hover
 *      drawer or top filter bar around the existing Sidebar without rewriting it).
 *   3. `replace` an entire Region (e.g. replace the built-in Sidebar with an Arc-style
 *      Spaces Sidebar, or replace the entire Root Workbench Shell with a tiling WM).
 * - Built-in automatic fault recovery: if a replacing or wrapping plugin throws at
 *   render time, `markFaulted(pluginId, regionId)` quarantines the broken contribution
 *   and instantaneously falls back to the next healthy implementation (or `@omni-builtin/*`).
 */

import type { Disposer, EffectScope } from "./scope.js";

/** Framework-agnostic component reference (typed to React.ComponentType in client bindings). */
export type GenericUIComponent<TProps = any> = (props: TProps) => any;
export type RegionWrapper<TProps = any> = (
  Inner: GenericUIComponent<TProps>
) => GenericUIComponent<TProps>;

export type StandardRegionId =
  | "app.shell"
  | "app.login"
  | "shell.activitybar"
  | "shell.sidebar"
  | "shell.header"
  | "shell.stage"
  | "stage.home"
  | "stage.emptyProject"
  | "stage.emptySession"
  | "chat.timeline"
  | "chat.eventCard"
  | "chat.execRail"
  | "chat.codeBlock"
  | "shell.composer"
  | "shell.mobileComposer"
  | "shell.workbench"
  | "shell.statusbar"
  | "shell.backdrop"
  | "shell.overlays"
  | (string & {});

export interface RegionMountEntry<TProps = any> {
  pluginId: string;
  priority: number;
  isBuiltin: boolean;
  component: GenericUIComponent<TProps>;
}

export interface RegionWrapEntry<TProps = any> {
  pluginId: string;
  priority: number;
  wrapper: RegionWrapper<TProps>;
}

export interface SlotContributionEntry<TItem = any> {
  id: string;
  pluginId: string;
  priority: number;
  item: TItem;
}

export interface ResolvedRegionDescriptor<TProps = any> {
  regionId: string;
  activeOwnerPluginId: string | null;
  component: GenericUIComponent<TProps> | null;
  fallbackComponent: GenericUIComponent<TProps> | null;
  /** Lists competing non-builtin plugins when >1 plugin tries to replace the same region. */
  competingPluginIds: string[];
  activeWrapperPluginIds: string[];
}

export class RegionRegistry {
  private replacements = new Map<string, Array<RegionMountEntry<any>>>();
  // Keep React component identities stable across unrelated slot updates.
  private composed = new WeakMap<RegionWrapEntry, WeakMap<GenericUIComponent, GenericUIComponent>>();
  private wrappers = new Map<string, Array<RegionWrapEntry<any>>>();
  private slots = new Map<string, Array<SlotContributionEntry<any>>>();
  private faultedKeys = new Set<string>();
  private suspendedPlugins = new Set<string>();
  private listeners = new Set<() => void>();
  private version = 0;

  private notify(): void {
    this.version += 1;
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Ignore listener errors
      }
    }
  }

  getRevision(): number {
    return this.version;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private faultKey(pluginId: string, targetId: string): string {
    return `${pluginId}::${targetId}`;
  }

  isPluginUsable(pluginId: string, targetId: string): boolean {
    return (
      !this.suspendedPlugins.has(pluginId) &&
      !this.faultedKeys.has(this.faultKey(pluginId, targetId))
    );
  }

  /** Called by Kernel when a plugin is overridden by another plugin via `overrides: [...]`. */
  setPluginSuspended(pluginId: string, suspended: boolean): void {
    const changed = suspended
      ? !this.suspendedPlugins.has(pluginId)
      : this.suspendedPlugins.has(pluginId);
    if (!changed) return;
    if (suspended) this.suspendedPlugins.add(pluginId);
    else this.suspendedPlugins.delete(pluginId);
    this.notify();
  }

  /** Called by `<RegionFaultBoundary>` if a plugin's component crashes at render time. */
  quarantineFaultedContribution(pluginId: string, targetId: string): void {
    const key = this.faultKey(pluginId, targetId);
    if (this.faultedKeys.has(key)) return;
    this.faultedKeys.add(key);
    this.notify();
  }

  clearPluginQuarantine(pluginId: string): void {
    let changed = false;
    for (const key of Array.from(this.faultedKeys)) {
      if (key.startsWith(`${pluginId}::`)) {
        this.faultedKeys.delete(key);
        changed = true;
      }
    }
    if (changed) this.notify();
  }

  /** Mount the default `@omni-builtin/*` implementation for a Region. */
  mountBuiltin<TProps = any>(
    regionId: StandardRegionId,
    builtinPluginId: string,
    scope: EffectScope,
    component: GenericUIComponent<TProps>
  ): Disposer {
    return this.mountInternal(regionId, {
      pluginId: builtinPluginId,
      priority: -1000,
      isBuiltin: true,
      component
    }, scope);
  }

  /** Replace an entire Region with a custom plugin component (e.g. custom Sidebar or Shell). */
  replace<TProps = any>(
    regionId: StandardRegionId,
    pluginId: string,
    scope: EffectScope,
    component: GenericUIComponent<TProps>,
    options?: { priority?: number | undefined }
  ): Disposer {
    this.clearPluginQuarantine(pluginId);
    return this.mountInternal(regionId, {
      pluginId,
      priority: options?.priority ?? 100,
      isBuiltin: false,
      component
    }, scope);
  }

  private mountInternal(
    regionId: string,
    entry: RegionMountEntry<any>,
    scope: EffectScope
  ): Disposer {
    const list = this.replacements.get(regionId) ?? [];
    list.push(entry);
    list.sort((a, b) => b.priority - a.priority);
    this.replacements.set(regionId, list);
    this.notify();

    return scope.onDispose(() => {
      const curr = this.replacements.get(regionId);
      if (!curr) return;
      const idx = curr.indexOf(entry);
      if (idx >= 0) {
        curr.splice(idx, 1);
        this.notify();
      }
    });
  }

  /** Wrap an existing Region component with a higher-order decorator without replacing it. */
  wrap<TProps = any>(
    regionId: StandardRegionId,
    pluginId: string,
    scope: EffectScope,
    wrapper: RegionWrapper<TProps>,
    options?: { priority?: number | undefined }
  ): Disposer {
    this.clearPluginQuarantine(pluginId);
    const list = this.wrappers.get(regionId) ?? [];
    const entry: RegionWrapEntry<TProps> = {
      pluginId,
      priority: options?.priority ?? 0,
      wrapper
    };
    list.push(entry);
    list.sort((a, b) => a.priority - b.priority);
    this.wrappers.set(regionId, list);
    this.notify();

    return scope.onDispose(() => {
      const curr = this.wrappers.get(regionId);
      if (!curr) return;
      const idx = curr.indexOf(entry);
      if (idx >= 0) {
        curr.splice(idx, 1);
        this.notify();
      }
    });
  }

  /** Resolve the active composed component + fallback for a Region. */
  resolveRegion<TProps = any>(regionId: StandardRegionId): ResolvedRegionDescriptor<TProps> {
    const mounts = this.replacements.get(regionId) ?? [];
    const usableMounts = mounts.filter((m) => this.isPluginUsable(m.pluginId, regionId));
    const builtinMount = mounts.find(
      (m) => m.isBuiltin && !this.faultedKeys.has(this.faultKey(m.pluginId, regionId))
    );
    const primary = usableMounts[0] ?? builtinMount ?? null;
    const competingPluginIds = usableMounts
      .filter((m) => !m.isBuiltin)
      .map((m) => m.pluginId);

    if (!primary) {
      return {
        regionId,
        activeOwnerPluginId: null,
        component: null,
        fallbackComponent: null,
        competingPluginIds,
        activeWrapperPluginIds: []
      };
    }

    const wraps = (this.wrappers.get(regionId) ?? []).filter((w) =>
      this.isPluginUsable(w.pluginId, regionId)
    );

    let composed: GenericUIComponent<TProps> = primary.component;
    const activeWrapperPluginIds: string[] = [];
    for (const w of wraps) {
      let cache = this.composed.get(w);
      if (!cache) {
        cache = new WeakMap();
        this.composed.set(w, cache);
      }
      let wrapped = cache.get(composed);
      if (!wrapped) {
        try {
          wrapped = w.wrapper(composed);
        } catch (error) {
          // Defer factory errors to the host's region error boundary.
          wrapped = () => { throw error; };
        }
        cache.set(composed, wrapped);
      }
      composed = wrapped;
      activeWrapperPluginIds.push(w.pluginId);
    }

    return {
      regionId,
      activeOwnerPluginId: primary.pluginId,
      component: composed,
      fallbackComponent: builtinMount?.component ?? null,
      competingPluginIds,
      activeWrapperPluginIds
    };
  }

  /** Contribute an item to a multi-item slot (Statusbar, Workbench Tabs, Menus, Commands, etc.). */
  contribute<TItem>(
    slotId: string,
    pluginId: string,
    scope: EffectScope,
    id: string,
    item: TItem,
    options?: { priority?: number | undefined }
  ): Disposer {
    const list = this.slots.get(slotId) ?? [];
    const entry: SlotContributionEntry<TItem> = {
      id,
      pluginId,
      priority: options?.priority ?? 0,
      item
    };
    list.push(entry);
    list.sort((a, b) => b.priority - a.priority);
    this.slots.set(slotId, list);
    this.notify();

    return scope.onDispose(() => {
      const curr = this.slots.get(slotId);
      if (!curr) return;
      const idx = curr.indexOf(entry);
      if (idx >= 0) {
        curr.splice(idx, 1);
        this.notify();
      }
    });
  }

  /** Query all active, non-suspended, non-quarantined items in a multi-item slot. */
  getSlotItems<TItem>(slotId: string): Array<SlotContributionEntry<TItem>> {
    const list = this.slots.get(slotId);
    if (!list || list.length === 0) return [];
    return list.filter((entry) => this.isPluginUsable(entry.pluginId, slotId));
  }
}
