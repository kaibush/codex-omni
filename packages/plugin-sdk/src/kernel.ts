import { hookPermission, operationPermission, satisfies, withDeadline } from "./policy.js";
/**
 * `OmniKernel` — Universal Cordis/VSCode-Grade Isomorphic Microkernel Runtime.
 *
 * Works identically on Browser Client, Fastify Server, and Studio Host Simulator:
 * 1. IoC Dependency Injection (`provideService`, `wrapService`, `getService`)
 * 2. Topological Plugin Activation & Lazy `activationEvents` (`onStartup`, `onCommand:*`, `onView:*`, `onRegion:*`)
 * 3. First-Class Module Override (`overrides: ["@omni-builtin/sidebar"]` suspends overridden
 *    plugins cleanly and automatically restores them when the overriding plugin stops or faults!)
 * 4. Atomic Zero-Restart Hot Reload (`hotReloadPlugin`) via `EffectScope` teardown & re-mount
 * 5. Command & `/slash` Command Bus + Scoped Reactive Plugin Configuration
 */

import {
  HookRegistry,
  type AroundMiddleware,
  type TapHandler,
  type WaterfallHandler
} from "./hooks.js";
import type { OmniPluginManifest, OmniPluginPermission } from "./manifest.js";
import {
  RegionRegistry,
  type GenericUIComponent,
  type RegionWrapper,
  type StandardRegionId
} from "./regions.js";
import { EffectScope, type Disposer } from "./scope.js";
import type {
  OmniMenuContributionSpec,
  OmniStatusbarItemSpec,
  OmniWorkbenchViewSpec,
  ServiceToken
} from "./services.js";

export type PluginRuntimeState =
  | "registered" // Installed & enabled, waiting for activationEvent or dependencies
  | "activating"
  | "active"
  | "suspended" // Cleanly suspended because another active plugin `overrides` it, or missing dependency
  | "disabled"
  | "faulted";

export interface CommandHandler {
  id: string;
  pluginId: string;
  title?: string | undefined;
  slash?: string | undefined;
  keybinding?: string | undefined;
  run: (...args: unknown[]) => unknown | Promise<unknown>;
}

export interface OmniPluginContext {
  readonly pluginId: string;
  readonly manifest: OmniPluginManifest;
  readonly scope: EffectScope;

  /** Check whether a permission is granted to this plugin. */
  hasPermission(perm: OmniPluginPermission): boolean;
  /** Resolve a relative asset path (`assets/logo.webp`) to its served URL. */
  assetUrl(relativePath: string): string;

  // --- IoC Service Access & Provision ---
  get<T>(token: ServiceToken<T> | string): T;
  optional<T>(token: ServiceToken<T> | string): T | undefined;
  provide<T>(token: ServiceToken<T> | string, implementation: T): Disposer;
  /** Decorate/wrap an existing IoC service (e.g. wrap `omni.conversation` methods). */
  wrapService<T>(token: ServiceToken<T> | string, decorator: (base: T) => T): Disposer;

  // --- Universal Hooks & Onion Interceptors ---
  hooks: {
    tap<TPayload = unknown>(
      hookName: string,
      handler: TapHandler<TPayload>,
      options?: { priority?: number }
    ): Disposer;
    waterfall<TValue, TContext = undefined>(
      hookName: string,
      handler: WaterfallHandler<TValue, TContext>,
      options?: { priority?: number }
    ): Disposer;
    around<TArgs, TResult>(
      hookName: string,
      middleware: AroundMiddleware<TArgs, TResult>,
      options?: { priority?: number }
    ): Disposer;
  };

  // --- Universal UI Regions, Wrappers, Statusbar, Views, Menus & Commands ---
  ui: {
    mountBuiltinRegion<TProps = any>(
      regionId: StandardRegionId,
      component: GenericUIComponent<TProps>
    ): Disposer;
    replaceRegion<TProps = any>(
      regionId: StandardRegionId,
      component: GenericUIComponent<TProps>,
      options?: { priority?: number }
    ): Disposer;
    wrapRegion<TProps = any>(
      regionId: StandardRegionId,
      wrapper: RegionWrapper<TProps>,
      options?: { priority?: number }
    ): Disposer;
    registerStatusbarItem(spec: OmniStatusbarItemSpec): Disposer;
    registerView(spec: OmniWorkbenchViewSpec): Disposer;
    registerMenu(spec: OmniMenuContributionSpec): Disposer;
    contributeSlot<TItem>(
      slotId: string,
      id: string,
      item: TItem,
      options?: { priority?: number }
    ): Disposer;
  };

  commands: {
    register(cmd: Omit<CommandHandler, "pluginId">): Disposer;
    execute<TRes = unknown>(commandId: string, ...args: unknown[]): Promise<TRes>;
    executeSlash<TRes = unknown>(slashText: string): Promise<TRes>;
  };

  // --- Scoped Plugin Settings ---
  settings: {
    getAll<T extends Record<string, unknown> = Record<string, unknown>>(): T;
    onChange<T extends Record<string, unknown> = Record<string, unknown>>(
      listener: (next: T) => void
    ): Disposer;
  };

  // --- Managed Timers & Disposers ---
  setInterval(cb: () => void, ms: number): Disposer;
  setTimeout(cb: () => void, ms: number): Disposer;
  onDispose(cleanup: Disposer): Disposer;
}

export interface OmniPluginDefinition {
  activate(ctx: OmniPluginContext): void | Promise<void>;
}

export function defineOmniPlugin(def: OmniPluginDefinition): OmniPluginDefinition {
  return def;
}
export const defineClientPlugin = defineOmniPlugin;
export const defineServerPlugin = defineOmniPlugin;

interface ManagedPluginRecord {
  manifest: OmniPluginManifest;
  loader: () => OmniPluginDefinition | Promise<OmniPluginDefinition>;
  enabled: boolean;
  state: PluginRuntimeState;
  grantedPermissions: Set<OmniPluginPermission>;
  assetBaseUrl: string;
  settings: Record<string, unknown>;
  settingsListeners: Set<(next: Record<string, unknown>) => void>;
  scope: EffectScope | null;
  activationMs?: number;
  lastError?: string | undefined;
}

interface ServiceRecord {
  base: unknown;
  ownerPluginId: string;
  wrappers: Array<{ pluginId: string; decorate: (prev: any) => any }>;
}

export interface OmniKernelOptions {
  /** Base URL generator for plugin assets, e.g. `(id, rel) => /api/plugins/${id}/assets/${rel}` */
  resolveAssetUrl?: ((pluginId: string, relativePath: string) => string) | undefined;
  /** When true, enforces strict permission checks on `ui:regions:override`, etc. Defaults to true. */
  target?: "client" | "server";
  activationTimeoutMs?: number;
  commandTimeoutMs?: number;
  enforcePermissions?: boolean | undefined;
}

export class OmniKernel {
  readonly hooks = new HookRegistry();
  readonly regions = new RegionRegistry();
  private readonly rootScope = new EffectScope("omni-kernel");
  private readonly services = new Map<string, ServiceRecord>();
  private readonly scopedServices = new Map<
    string,
    (pluginId: string, scope: EffectScope) => unknown
  >();
  private readonly plugins = new Map<string, ManagedPluginRecord>();
  private readonly commands = new Map<string, CommandHandler>();
  private readonly slashIndex = new Map<string, string>();
  private readonly firedEvents = new Set<string>();
  private revision = 0;
  getRevision() {
    return this.revision;
  }
  private readonly stateListeners = new Set<() => void>();
  private readonly options: OmniKernelOptions;

  constructor(options: OmniKernelOptions = {}) {
    this.options = options;
  }

  subscribe(listener: () => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private notifyState(): void {
    this.revision++;
    for (const listener of this.stateListeners) {
      try {
        listener();
      } catch {
        // Ignore listener error
      }
    }
  }

  // --------------------------------------------------------------------------
  // Core Host Service Registration
  // --------------------------------------------------------------------------

  provideCoreService<T>(token: ServiceToken<T> | string, implementation: T): () => void {
    const id = typeof token === "string" ? token : token.id;
    const service = { base: implementation, ownerPluginId: "@omni-kernel", wrappers: [] };
    this.services.set(id, service);
    return () => {
      if (this.services.get(id) === service) this.services.delete(id);
    };
  }

  /** Bind host resources to the requesting plugin, including callbacks after activation. */
  provideScopedService<T>(
    token: ServiceToken<T>,
    create: (pluginId: string, scope: EffectScope) => T
  ): () => void {
    this.scopedServices.set(token.id, create);
    return () => {
      if (this.scopedServices.get(token.id) === create) this.scopedServices.delete(token.id);
    };
  }

  getService<T>(token: ServiceToken<T> | string): T {
    const val = this.getOptionalService(token);
    if (val === undefined) {
      const id = typeof token === "string" ? token : token.id;
      throw new Error(`OmniKernel: required service "${id}" is not registered`);
    }
    return val;
  }

  getOptionalService<T>(token: ServiceToken<T> | string): T | undefined {
    const id = typeof token === "string" ? token : token.id;
    const rec = this.services.get(id);
    if (!rec) return undefined;
    let current = rec.base;
    for (const w of rec.wrappers) {
      current = w.decorate(current);
    }
    return current as T;
  }

  // --------------------------------------------------------------------------
  // Plugin Registration, Lifecycle, Overrides & Atomic Hot-Reload
  // --------------------------------------------------------------------------

  registerPlugin(input: {
    manifest: OmniPluginManifest;
    loader: () => OmniPluginDefinition | Promise<OmniPluginDefinition>;
    enabled?: boolean | undefined;
    settings?: Record<string, unknown> | undefined;
    grantedPermissions?: OmniPluginPermission[] | undefined;
    assetBaseUrl?: string | undefined;
  }): void {
    const { manifest } = input;
    if (this.plugins.has(manifest.id)) {
      throw new Error(`Plugin "${manifest.id}" already registered; use hotReloadPlugin`);
    }
    const defaultSettings: Record<string, unknown> = {};
    for (const field of manifest.contributes.configuration) {
      defaultSettings[field.key] = field.default;
    }
    const granted = manifest.permissions.filter(
      (p) => !input.grantedPermissions || input.grantedPermissions.includes(p)
    );

    this.plugins.set(manifest.id, {
      manifest,
      loader: input.loader,
      enabled: input.enabled ?? true,
      state: (input.enabled ?? true) ? "registered" : "disabled",
      grantedPermissions: new Set(granted),
      assetBaseUrl: input.assetBaseUrl ?? `/api/plugins/${manifest.id}/assets`,
      settings: { ...defaultSettings, ...(input.settings ?? {}) },
      settingsListeners: new Set(),
      scope: null
    });
    this.notifyState();
  }

  listPlugins(): Array<{
    id: string;
    manifest: OmniPluginManifest;
    enabled: boolean;
    state: PluginRuntimeState;
    overriddenBy: string | null;
    lastError?: string | undefined;
  }> {
    const out: Array<{
      id: string;
      manifest: OmniPluginManifest;
      enabled: boolean;
      state: PluginRuntimeState;
      overriddenBy: string | null;
      lastError?: string | undefined;
    }> = [];
    for (const rec of this.plugins.values()) {
      out.push({
        id: rec.manifest.id,
        manifest: rec.manifest,
        enabled: rec.enabled,
        state: rec.state,
        overriddenBy: this.findActiveOverrider(rec.manifest.id),
        lastError: rec.lastError
      });
    }
    return out;
  }

  private findActiveOverrider(targetPluginId: string): string | null {
    for (const rec of this.plugins.values()) {
      if (
        rec.enabled &&
        rec.state === "active" &&
        rec.manifest.id !== targetPluginId &&
        rec.manifest.overrides.includes(targetPluginId)
      ) {
        return rec.manifest.id;
      }
    }
    return null;
  }

  private missing(manifest: OmniPluginManifest): string[] {
    const missing = manifest.inject.filter((id) => {
      if (this.options.target === "server" && id.startsWith("omni.")) return false;
      if (this.options.target === "client" && id.startsWith("server.")) return false;
      return !this.services.has(id) && !this.scopedServices.has(id);
    });
    for (const [id, range] of Object.entries(manifest.dependencies ?? {})) {
      const dep = this.plugins.get(id);
      if (dep?.state !== "active" || !satisfies(dep.manifest.version, range))
        missing.push(id + "@" + range);
    }
    return missing;
  }

  private areDependenciesSatisfied(manifest: OmniPluginManifest): boolean {
    return this.missing(manifest).length === 0;
  }

  diagnostics() {
    return this.listPlugins().map(({ id, state, lastError, manifest, overriddenBy }) => ({
      id,
      state,
      lastError,
      overriddenBy,
      missing: this.missing(manifest),
      activationMs: this.plugins.get(id)?.activationMs,
      commands: this.listCommands()
        .filter((cmd) => cmd.pluginId === id)
        .map((cmd) => cmd.id)
    }));
  }

  async restartPlugin(id: string) {
    const rec = this.plugins.get(id);
    if (!rec?.enabled) return;
    await this.deactivateRecord(rec, "registered");
    this.regions.clearPluginQuarantine(id);
    await this.reconcileGraph();
  }

  private shouldActivateNow(rec: ManagedPluginRecord): boolean {
    const events = rec.manifest.activationEvents;
    if (
      rec.manifest.contributes.commands.some(
        (c) =>
          this.firedEvents.has("onCommand:" + c.command) ||
          (c.slash && this.firedEvents.has("onSlash:/" + c.slash.replace(/^\//, "")))
      )
    )
      return true;
    if (rec.manifest.contributes.views.some((v) => this.firedEvents.has("onView:" + v.id)))
      return true;
    if (events.includes("*") || events.includes("onStartup")) return true;
    for (const ev of events) {
      if (this.firedEvents.has(ev)) return true;
    }
    return false;
  }

  /** Bootstraps `onStartup` plugins and reconciles dependency + override graph. */
  async start(): Promise<void> {
    this.firedEvents.add("onStartup");
    await this.reconcileGraph();
  }

  /** Trigger a lazy activation event (e.g. `onView:sql-console`, `onCommand:arc.toggle`). */
  async triggerActivationEvent(event: string): Promise<void> {
    if (this.firedEvents.has(event)) return;
    this.firedEvents.add(event);
    await this.reconcileGraph();
  }

  /** Reconciles overrides, dependencies, activations, and suspensions in topological order. */
  async reconcileGraph(): Promise<void> {
    // Only a successful activation may displace a working module. Revisit earlier
    // records when providers or overrides change, but never spin on a cyclic graph.
    const attempted = new Set<ManagedPluginRecord>();
    let changed = true;
    while (changed && !this.rootScope.isDisposed) {
      changed = false;
      for (const rec of this.plugins.values()) {
        if (!rec.enabled || rec.state === "faulted" || rec.state === "activating") continue;
        const id = rec.manifest.id;
        const suspended = Boolean(this.findActiveOverrider(id));
        this.regions.setPluginSuspended(id, suspended);
        if (suspended || !this.areDependenciesSatisfied(rec.manifest)) {
          const next = suspended ? "suspended" : "registered";
          if (rec.state === "active") {
            await this.deactivateRecord(rec, next);
            changed = true;
          } else {
            rec.state = next;
          }
          continue;
        }
        if (rec.state === "suspended") rec.state = "registered";
        if (rec.state !== "registered" || !this.shouldActivateNow(rec) || attempted.has(rec))
          continue;
        attempted.add(rec);
        if (await this.activateRecord(rec)) changed = true;
      }
    }
    this.notifyState();
  }

  private async activateRecord(rec: ManagedPluginRecord): Promise<boolean> {
    rec.state = "activating";
    rec.lastError = undefined;
    const scope = this.rootScope.fork(rec.manifest.id);
    rec.scope = scope;

    try {
      const start = Date.now();
      const timeout = this.options.activationTimeoutMs ?? 15000;
      const mod = await withDeadline(
        Promise.resolve(rec.loader()),
        timeout,
        "load " + rec.manifest.id,
        scope.signal
      );
      if (scope.isDisposed || this.rootScope.isDisposed || rec.scope !== scope) return false;
      const ctx = this.createPluginContext(rec, scope);
      await withDeadline(
        Promise.resolve(mod.activate(ctx)),
        timeout,
        "activate " + rec.manifest.id,
        scope.signal
      );
      rec.activationMs = Date.now() - start;
      if (scope.isDisposed || this.rootScope.isDisposed || rec.scope !== scope) return false;
      rec.state = "active";
      void this.hooks.emit("plugin:activated", { pluginId: rec.manifest.id });
      return true;
    } catch (err) {
      if (scope.isDisposed || rec.scope !== scope) return false;
      rec.lastError = err instanceof Error ? err.message : String(err);
      rec.state = "faulted";
      rec.scope = null;
      await scope.dispose();
      void this.hooks.emit("plugin:faulted", {
        pluginId: rec.manifest.id,
        error: rec.lastError
      });
      return false;
    }
  }

  private async deactivateRecord(
    rec: ManagedPluginRecord,
    nextState: PluginRuntimeState
  ): Promise<void> {
    const scope = rec.scope;
    rec.scope = null;
    rec.state = nextState;
    await scope?.dispose();
    if (scope) void this.hooks.emit("plugin:deactivated", { pluginId: rec.manifest.id });

    // Cascade suspend any active plugins whose `inject` depended on a service this plugin removed
    for (const other of this.plugins.values()) {
      if (other.state === "active" && !this.areDependenciesSatisfied(other.manifest)) {
        await this.deactivateRecord(other, "registered");
      }
    }
  }

  /** Enable or disable a plugin at runtime with zero host restart (auto-restores overridden built-ins). */
  async setPluginEnabled(pluginId: string, enabled: boolean): Promise<void> {
    const rec = this.plugins.get(pluginId);
    if (!rec || rec.enabled === enabled) return;
    rec.enabled = enabled;
    if (!enabled) {
      await this.deactivateRecord(rec, "disabled");
      this.regions.clearPluginQuarantine(pluginId);
    } else {
      rec.state = "registered";
      rec.lastError = undefined;
      this.regions.clearPluginQuarantine(pluginId);
    }
    await this.reconcileGraph();
  }

  /**
   * Zero-downtime atomic hot-reload (`codex-omni-studio` Dev-Link or version upgrade):
   * tears down old EffectScope and mounts the updated module in <50ms.
   */
  async hotReloadPlugin(
    manifest: OmniPluginManifest,
    loader: () => OmniPluginDefinition | Promise<OmniPluginDefinition>,
    options?: {
      enabled?: boolean;
      grantedPermissions?: OmniPluginPermission[];
      settings?: Record<string, unknown>;
      assetBaseUrl?: string;
    }
  ): Promise<void> {
    const existing = this.plugins.get(manifest.id);
    const preservedSettings = existing?.settings;
    const wasEnabled = existing ? existing.enabled : true;

    if (existing) {
      await this.deactivateRecord(existing, "disabled");
      this.plugins.delete(manifest.id);
      this.regions.clearPluginQuarantine(manifest.id);
    }

    this.registerPlugin({
      manifest,
      loader,
      enabled: options?.enabled ?? wasEnabled,
      grantedPermissions:
        options?.grantedPermissions ?? (existing ? [...existing.grantedPermissions] : undefined),
      settings: options?.settings ?? preservedSettings,
      assetBaseUrl: options?.assetBaseUrl ?? existing?.assetBaseUrl
    });
    await this.reconcileGraph();
  }

  /** Completely uninstall a plugin and restore any built-in modules it overrode. */
  async uninstallPlugin(pluginId: string): Promise<void> {
    const rec = this.plugins.get(pluginId);
    if (!rec) return;
    await this.deactivateRecord(rec, "disabled");
    this.regions.clearPluginQuarantine(pluginId);
    this.regions.setPluginSuspended(pluginId, false);
    this.plugins.delete(pluginId);
    await this.reconcileGraph();
  }

  /**
   * Called by `<RegionFaultBoundary>` if a plugin crashes during UI render:
   * quarantines the faulty plugin and automatically restores any overridden `@omni-builtin/*` module!
   */
  async reportPluginRenderFault(pluginId: string, regionId: string, error: unknown): Promise<void> {
    this.regions.quarantineFaultedContribution(pluginId, regionId);
    const rec = this.plugins.get(pluginId);
    if (rec && rec.manifest.kind !== "builtin") {
      rec.lastError = error instanceof Error ? error.message : String(error);
      await this.deactivateRecord(rec, "faulted");
      await this.reconcileGraph();
    }
  }

  updatePluginSettings(pluginId: string, patch: Record<string, unknown>): void {
    const rec = this.plugins.get(pluginId);
    if (!rec) return;
    rec.settings = { ...rec.settings, ...patch };
    for (const listener of rec.settingsListeners) {
      try {
        listener(rec.settings);
      } catch {
        // Isolate listener error
      }
    }
  }

  // --------------------------------------------------------------------------
  // Command & Slash Command Execution
  // --------------------------------------------------------------------------

  async executeCommand<TRes = unknown>(commandId: string, ...args: unknown[]): Promise<TRes> {
    await this.triggerActivationEvent(`onCommand:${commandId}`);
    const cmd = this.commands.get(commandId);
    if (!cmd) {
      throw new Error(`OmniKernel: command "${commandId}" is not registered`);
    }
    return withDeadline(
      this.hooks.runAround(
        "command:execute",
        { commandId, args },
        async (finalPayload) => (await cmd.run(...finalPayload.args)) as TRes
      ),
      this.options.commandTimeoutMs ?? 30000,
      commandId,
      this.plugins.get(cmd.pluginId)?.scope?.signal
    );
  }

  async executeSlashCommand<TRes = unknown>(slashInput: string): Promise<TRes> {
    const trimmed = slashInput.trim();
    const parts = trimmed.split(/\s+/);
    const trigger = parts[0] ?? "";
    const rest = trimmed.slice(trigger.length).trim();
    const normalized = trigger.startsWith("/") ? trigger : `/${trigger}`;

    await this.triggerActivationEvent(`onSlash:${normalized}`);
    const cmdId = this.slashIndex.get(normalized);
    if (!cmdId) {
      throw new Error(`OmniKernel: slash command "${normalized}" is not registered`);
    }
    return this.executeCommand<TRes>(cmdId, rest);
  }

  commandCatalog(): Omit<CommandHandler, "run">[] {
    const result = new Map<string, Omit<CommandHandler, "run">>();
    for (const rec of this.plugins.values()) {
      if (!rec.enabled || rec.state !== "registered") continue;
      for (const { command, ...spec } of rec.manifest.contributes.commands) {
        result.set(command, { id: command, pluginId: rec.manifest.id, ...spec });
      }
    }
    for (const { id, pluginId, title, keybinding, slash } of this.commands.values())
      result.set(id, { id, pluginId, title, keybinding, slash });
    return [...result.values()];
  }

  async trySlash(input: string): Promise<boolean> {
    const slash = input.trim().split(/\s+/)[0];
    if (!slash?.startsWith("/")) return false;
    if (
      !this.slashIndex.has(slash) &&
      ![...this.plugins.values()].some(
        (p) =>
          p.enabled &&
          (p.manifest.activationEvents.includes("onSlash:" + slash) ||
            p.manifest.contributes.commands.some(
              (c) => c.slash && "/" + c.slash.replace(/^\//, "") === slash
            ))
      )
    )
      return false;
    await this.executeSlashCommand(input);
    return true;
  }

  listCommands(): CommandHandler[] {
    return Array.from(this.commands.values());
  }

  async dispose(): Promise<void> {
    await this.rootScope.dispose();
    this.plugins.clear();
    this.services.clear();
    this.scopedServices.clear();
    this.stateListeners.clear();
    this.firedEvents.clear();
    this.commands.clear();
    this.slashIndex.clear();
  }

  // --------------------------------------------------------------------------
  // Scoped Plugin Context Factory
  // --------------------------------------------------------------------------

  private assertPermission(rec: ManagedPluginRecord, perm: OmniPluginPermission): void {
    if (this.options.enforcePermissions === false || rec.manifest.kind === "builtin") return;
    if (!rec.grantedPermissions.has(perm)) {
      throw new Error(`Plugin "${rec.manifest.id}" lacks required permission "${perm}"`);
    }
  }

  private createPluginContext(rec: ManagedPluginRecord, scope: EffectScope): OmniPluginContext {
    const pluginId = rec.manifest.id;
    const isBuiltin = rec.manifest.kind === "builtin";
    const local = new Map<string, unknown>();
    const check = (permission?: OmniPluginPermission) => {
      scope.signal.throwIfAborted();
      if (permission) this.assertPermission(rec, permission);
    };
    const guard = (id: string, base: unknown) => {
      if (!base || typeof base !== "object" || !/^(omni|server)\./.test(id)) return base;
      const facade = Object.create(null);
      for (const key of Object.keys(base)) {
        const permission = operationPermission(id, key);
        const value = Object.getOwnPropertyDescriptor(base, key)?.value;
        if (typeof value !== "function") {
          Object.defineProperty(facade, key, {
            enumerable: true,
            get() {
              check(permission);
              return Reflect.get(base, key);
            }
          });
          continue;
        }
        facade[key] = (...args: unknown[]) => {
          check(permission);
          const result = value.apply(base, args);
          return typeof result === "function" ? scope.onDispose(result) : result;
        };
      }
      return Object.freeze(facade);
    };
    const optional = <T>(token: ServiceToken<T> | string): T | undefined => {
      const id = typeof token === "string" ? token : token.id;
      const create = this.scopedServices.get(id);
      check();
      if (!create) return guard(id, this.getOptionalService(token)) as T | undefined;
      if (!local.has(id)) local.set(id, guard(id, create(pluginId, scope)));
      return local.get(id) as T;
    };

    return {
      pluginId,
      manifest: rec.manifest,
      scope,

      hasPermission: (perm) => !scope.isDisposed && (isBuiltin || rec.grantedPermissions.has(perm)),

      assetUrl: (relativePath) => {
        const clean = relativePath.replace(/^asset:\/\//, "").replace(/^\/+/, "");
        if (this.options.resolveAssetUrl) {
          return this.options.resolveAssetUrl(pluginId, clean);
        }
        return `${rec.assetBaseUrl.replace(/\/$/, "")}/${clean}`;
      },

      get: <T>(token: ServiceToken<T> | string) => {
        const service = optional<T>(token);
        return service === undefined ? this.getService<T>(token) : service;
      },
      optional,

      provide: (token, implementation) => {
        const id = typeof token === "string" ? token : token.id;
        check();
        if (this.services.has(id) || this.scopedServices.has(id) || /^(omni|server)\./.test(id))
          throw new Error("Reserved or duplicate service " + id);
        this.services.set(id, {
          base: implementation,
          ownerPluginId: pluginId,
          wrappers: []
        });
        return scope.onDispose(() => {
          const curr = this.services.get(id);
          if (curr?.ownerPluginId === pluginId) {
            this.services.delete(id);
          }
        });
      },

      wrapService: (token, decorator) => {
        const id = typeof token === "string" ? token : token.id;
        const svc = this.services.get(id);
        if (!svc) {
          throw new Error(`Cannot wrap unregistered service "${id}"`);
        }
        check();
        for (const key of Object.keys(svc.base as object)) check(operationPermission(id, key));
        const entry = { pluginId, decorate: decorator };
        svc.wrappers.push(entry);
        return scope.onDispose(() => {
          const idx = svc.wrappers.indexOf(entry);
          if (idx >= 0) svc.wrappers.splice(idx, 1);
        });
      },

      hooks: {
        tap: (hookName, handler, opts) => {
          check(hookPermission(hookName, true));
          return this.hooks.tap(hookName, pluginId, scope, handler, opts);
        },
        waterfall: (hookName, handler, opts) => {
          check(hookPermission(hookName, false));
          return this.hooks.waterfall(hookName, pluginId, scope, handler, opts);
        },
        around: (hookName, middleware, opts) => {
          check(hookPermission(hookName, false));
          return this.hooks.around(hookName, pluginId, scope, middleware, opts);
        }
      },

      ui: {
        mountBuiltinRegion: (regionId, component) => {
          if (!isBuiltin) {
            throw new Error(`Only @omni-builtin/* plugins may call mountBuiltinRegion`);
          }
          return this.regions.mountBuiltin(regionId, pluginId, scope, component);
        },
        replaceRegion: (regionId, component, opts) => {
          check("ui:regions:override");
          return this.regions.replace(regionId, pluginId, scope, component, opts);
        },
        wrapRegion: (regionId, wrapper, opts) => {
          check("ui:regions:wrap");
          return this.regions.wrap(regionId, pluginId, scope, wrapper, opts);
        },
        registerStatusbarItem: (spec) => {
          check("ui:statusbar");
          const slotId = spec.alignment === "left" ? "statusbar:left" : "statusbar:right";
          return this.regions.contribute(slotId, pluginId, scope, spec.id, spec, {
            priority: spec.priority
          });
        },
        registerView: (spec) => {
          check(spec.container === "page.route" ? "ui:routes" : "ui:workbench");
          return this.regions.contribute(
            `views:${spec.container}`,
            pluginId,
            scope,
            spec.id,
            spec,
            { priority: spec.order ?? 0 }
          );
        },
        registerMenu: (spec) => {
          check("ui:workbench");
          return this.regions.contribute(`menu:${spec.menuId}`, pluginId, scope, spec.id, spec);
        },
        contributeSlot: (slotId, id, item, opts) => {
          check(
            slotId.startsWith("statusbar:")
              ? "ui:statusbar"
              : slotId === "views:page.route"
                ? "ui:routes"
                : "ui:workbench"
          );
          return this.regions.contribute(slotId, pluginId, scope, id, item, opts);
        }
      },

      commands: {
        register: (cmd) => {
          check();
          const spec = rec.manifest.contributes.commands.find((c) => c.command === cmd.id);
          const full: CommandHandler = { ...spec, ...cmd, pluginId };
          const normSlash = full.slash ? "/" + full.slash.replace(/^\//, "") : null;
          if (this.commands.has(cmd.id) || (normSlash && this.slashIndex.has(normSlash)))
            throw new Error("Duplicate command or slash " + cmd.id);
          this.commands.set(cmd.id, full);
          this.notifyState();
          if (normSlash) {
            this.slashIndex.set(normSlash, cmd.id);
          }
          return scope.onDispose(() => {
            if (this.commands.get(cmd.id) === full) {
              this.commands.delete(cmd.id);
              this.notifyState();
            }
            if (normSlash && this.slashIndex.get(normSlash) === cmd.id) {
              this.slashIndex.delete(normSlash);
            }
          });
        },
        execute: (cmdId, ...args) => {
          check();
          return this.executeCommand(cmdId, ...args);
        },
        executeSlash: (slashText) => {
          check();
          return this.executeSlashCommand(slashText);
        }
      },

      settings: {
        getAll: <T extends Record<string, unknown>>() => ({ ...rec.settings }) as T,
        onChange: <T extends Record<string, unknown>>(listener: (next: T) => void) => {
          const wrapped = (next: Record<string, unknown>) => listener(next as T);
          rec.settingsListeners.add(wrapped);
          return scope.onDispose(() => {
            rec.settingsListeners.delete(wrapped);
          });
        }
      },

      setInterval: (cb, ms) => scope.setInterval(cb, ms),
      setTimeout: (cb, ms) => scope.setTimeout(cb, ms),
      onDispose: (cleanup) => scope.onDispose(cleanup)
    };
  }
}
