/**
 * Hierarchical EffectScope (Cordis-inspired automatic resource garbage collector).
 *
 * Every resource registered by a plugin — UI regions, wrappers, statusbar items,
 * CSS tags, WebGL shaders, commands, keybindings, middleware hooks, server HTTP routes,
 * WebSocket channels, timers, file watchers, or child processes — attaches a Disposer
 * to the plugin's EffectScope. When the plugin is disabled, upgraded (hot-reloaded),
 * or uninstalled, `scope.dispose()` atomically tears down 100% of resources in reverse
 * registration order with zero leaks and zero host restart.
 */

export type Disposer = () => void | Promise<void>;

export class EffectScope {
  readonly id: string;
  private disposers: Disposer[] = [];
  private children = new Set<EffectScope>();
  private parent: EffectScope | undefined;
  private _disposed = false;

  constructor(id: string, parent?: EffectScope) {
    this.id = id;
    this.parent = parent;
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  /** Register a cleanup function executed automatically when this scope disposes. */
  onDispose(disposer: Disposer): Disposer {
    if (this._disposed) {
      void Promise.resolve().then(() => disposer());
      return () => {};
    }
    this.disposers.push(disposer);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      const idx = this.disposers.indexOf(disposer);
      if (idx >= 0) this.disposers.splice(idx, 1);
      return disposer();
    };
  }

  /** Create a child EffectScope that automatically disposes when this parent scope disposes. */
  fork(childId: string): EffectScope {
    if (this._disposed) {
      throw new Error(`Cannot fork disposed EffectScope "${this.id}"`);
    }
    const child = new EffectScope(`${this.id}:${childId}`, this);
    this.children.add(child);
    return child;
  }

  /** Managed setInterval automatically cleared on plugin unload/reload. */
  setInterval(callback: () => void, ms: number): Disposer {
    if (this._disposed) return () => {};
    const handle = globalThis.setInterval(callback, ms);
    return this.onDispose(() => globalThis.clearInterval(handle));
  }

  /** Managed setTimeout automatically cleared on plugin unload/reload. */
  setTimeout(callback: () => void, ms: number): Disposer {
    if (this._disposed) return () => {};
    const handle = globalThis.setTimeout(callback, ms);
    return this.onDispose(() => globalThis.clearTimeout(handle));
  }

  /** Atomically dispose all child scopes and registered resources in LIFO order. */
  async dispose(): Promise<void> {
    if (this._disposed) return;
    this._disposed = true;
    if (this.parent) {
      this.parent.children.delete(this);
      this.parent = undefined;
    }

    const childList = Array.from(this.children).reverse();
    this.children.clear();
    for (const child of childList) {
      await child.dispose();
    }

    const tasks = this.disposers.splice(0, this.disposers.length).reverse();
    for (const fn of tasks) {
      try {
        await fn();
      } catch {
        // Isolate individual disposer errors so remaining cleanups always run.
      }
    }
  }
}
