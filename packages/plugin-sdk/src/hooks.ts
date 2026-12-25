/**
 * Universal Hook & Onion Middleware Pipeline (`HookRegistry`).
 *
 * Allows plugins to observe, transform, or intercept ANY operation in Codex Omni:
 * - `tap`: Non-blocking event observer (e.g., `turn:completed`, `session:switched`)
 * - `waterfall`: Sequential value transformer (e.g., `prompt:transform`, `menu:items`, `markdown:ast`)
 * - `around`: Full onion interceptor wrapping core actions (e.g., `conversation:send`,
 *   `tool:execute`, `files:write`, `git:commit`, `http:request`) — plugins can inspect,
 *   mutate arguments, short-circuit, retry, or decorate results.
 */

import type { Disposer, EffectScope } from "./scope.js";

export interface HookRegistrationOptions {
  priority?: number | undefined;
}

interface Entry<Fn> {
  pluginId: string;
  priority: number;
  fn: Fn;
}

export type TapHandler<TPayload = unknown> = (payload: TPayload) => void | Promise<void>;

export type WaterfallHandler<TValue = unknown, TContext = unknown> = (
  value: TValue,
  context: TContext
) => TValue | Promise<TValue>;

export type AroundMiddleware<TArgs = unknown, TResult = unknown> = (
  args: TArgs,
  next: (nextArgs: TArgs) => Promise<TResult>
) => Promise<TResult>;

export class HookRegistry {
  private taps = new Map<string, Array<Entry<TapHandler<any>>>>();
  private waterfalls = new Map<string, Array<Entry<WaterfallHandler<any, any>>>>();
  private arounds = new Map<string, Array<Entry<AroundMiddleware<any, any>>>>();

  private insertSorted<Fn>(list: Array<Entry<Fn>>, item: Entry<Fn>): void {
    list.push(item);
    list.sort((a, b) => b.priority - a.priority);
  }

  /** Subscribe to a lifecycle or domain broadcast hook. */
  tap<TPayload = unknown>(
    hookName: string,
    pluginId: string,
    scope: EffectScope,
    handler: TapHandler<TPayload>,
    options?: HookRegistrationOptions
  ): Disposer {
    const list = this.taps.get(hookName) ?? [];
    const entry: Entry<TapHandler<TPayload>> = {
      pluginId,
      priority: options?.priority ?? 0,
      fn: handler
    };
    this.insertSorted(list, entry);
    this.taps.set(hookName, list);
    return scope.onDispose(() => {
      const curr = this.taps.get(hookName);
      if (!curr) return;
      const idx = curr.indexOf(entry);
      if (idx >= 0) curr.splice(idx, 1);
    });
  }

  async emit<TPayload = unknown>(hookName: string, payload: TPayload): Promise<void> {
    const list = this.taps.get(hookName);
    if (!list || list.length === 0) return;
    for (const entry of [...list]) {
      try {
        await entry.fn(payload);
      } catch {
        // Fault isolation: one faulty observer never breaks host execution.
      }
    }
  }

  /** Register a sequential data-transformation pipeline handler. */
  waterfall<TValue, TContext = undefined>(
    hookName: string,
    pluginId: string,
    scope: EffectScope,
    handler: WaterfallHandler<TValue, TContext>,
    options?: HookRegistrationOptions
  ): Disposer {
    const list = this.waterfalls.get(hookName) ?? [];
    const entry: Entry<WaterfallHandler<TValue, TContext>> = {
      pluginId,
      priority: options?.priority ?? 0,
      fn: handler
    };
    this.insertSorted(list, entry);
    this.waterfalls.set(hookName, list);
    return scope.onDispose(() => {
      const curr = this.waterfalls.get(hookName);
      if (!curr) return;
      const idx = curr.indexOf(entry);
      if (idx >= 0) curr.splice(idx, 1);
    });
  }

  async runWaterfall<TValue, TContext = undefined>(
    hookName: string,
    initialValue: TValue,
    context: TContext
  ): Promise<TValue> {
    const list = this.waterfalls.get(hookName);
    if (!list || list.length === 0) return initialValue;
    let current = initialValue;
    for (const entry of [...list]) {
      current = await entry.fn(current, context);
    }
    return current;
  }

  /** Register an onion middleware around any host or service operation. */
  around<TArgs, TResult>(
    hookName: string,
    pluginId: string,
    scope: EffectScope,
    middleware: AroundMiddleware<TArgs, TResult>,
    options?: HookRegistrationOptions
  ): Disposer {
    const list = this.arounds.get(hookName) ?? [];
    const entry: Entry<AroundMiddleware<TArgs, TResult>> = {
      pluginId,
      priority: options?.priority ?? 0,
      fn: middleware
    };
    this.insertSorted(list, entry);
    this.arounds.set(hookName, list);
    return scope.onDispose(() => {
      const curr = this.arounds.get(hookName);
      if (!curr) return;
      const idx = curr.indexOf(entry);
      if (idx >= 0) curr.splice(idx, 1);
    });
  }

  async runAround<TArgs, TResult>(
    hookName: string,
    args: TArgs,
    coreAction: (finalArgs: TArgs) => Promise<TResult>
  ): Promise<TResult> {
    const list = this.arounds.get(hookName);
    if (!list || list.length === 0) return coreAction(args);
    const chain = [...list];
    const dispatch = (index: number, currentArgs: TArgs): Promise<TResult> => {
      const entry = chain[index];
      if (!entry) return coreAction(currentArgs);
      return entry.fn(currentArgs, (nextArgs) => dispatch(index + 1, nextArgs));
    };
    return dispatch(0, args);
  }
}
