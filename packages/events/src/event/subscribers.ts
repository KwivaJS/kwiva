// Per-event subscriber registry — listener name → ordered handler entries.
// Kept per event (not a module global) so each `defineEvent` const identity
// owns its own delivery; `emit` fans out to every subscriber regardless of
// listener name. Entries carry priority and one-shot metadata, mirroring
// Laravel's listener ordering without an engine dependency.

import type { EventEnvelope } from "./envelope";

/** A handler invoked with a payload and, when bus-driven, its envelope. */
export type EventHandlerFn<TData> = (
  data: TData,
  envelope?: EventEnvelope<TData & Record<string, unknown>>
) => unknown;

/** Optional delivery metadata for one subscription. */
export interface SubscribeOptions {
  /** Higher priority runs first; ties keep registration order. */
  readonly priority?: number;
  /** Remove the subscription after its first invocation. */
  readonly once?: boolean;
}

export interface SubscriberRegistry<TData> {
  /** Subscribe `handler` under `listener`; returns an unsubscribe function. */
  add(
    listener: string,
    handler: EventHandlerFn<TData>,
    options?: SubscribeOptions
  ): () => void;
  /** Every subscribed handler in priority order (highest first). */
  handlers(): EventHandlerFn<TData>[];
  /** Routing names currently subscribed. */
  names(): readonly string[];
  /** Whether any handler is subscribed. */
  hasListeners(): boolean;
  /** Remove every subscription. */
  clear(): void;
}

interface Entry<TData> {
  readonly handler: EventHandlerFn<TData>;
  readonly name: string;
  readonly priority: number;
  readonly order: number;
  readonly once: boolean;
  active: boolean;
}

/** Create an empty per-event subscriber registry. */
export function createSubscriberRegistry<TData>(): SubscriberRegistry<TData> {
  const subscribers = new Map<string, Set<Entry<TData>>>();
  let sequence = 0;

  function detach(name: string, entry: Entry<TData>): void {
    const set = subscribers.get(name);
    if (set === undefined) return;
    set.delete(entry);
    if (set.size === 0) subscribers.delete(name);
  }

  return {
    add(listener, handler, options = {}) {
      const entry: Entry<TData> = {
        handler,
        name: listener,
        priority: options.priority ?? 0,
        order: sequence++,
        once: options.once ?? false,
        active: true,
      };
      let set = subscribers.get(listener);
      if (set === undefined) {
        set = new Set();
        subscribers.set(listener, set);
      }
      set.add(entry);
      return () => {
        if (!entry.active) return;
        entry.active = false;
        detach(listener, entry);
      };
    },
    handlers() {
      const entries: Entry<TData>[] = [];
      for (const set of subscribers.values()) {
        for (const entry of set) if (entry.active) entries.push(entry);
      }
      entries.sort((a, b) => b.priority - a.priority || a.order - b.order);
      return entries.map((entry) => (data: TData, envelope) => {
        if (!entry.active) return undefined;
        if (entry.once) {
          entry.active = false;
          detach(entry.name, entry);
        }
        return entry.handler(data, envelope);
      });
    },
    names() {
      return [...subscribers.keys()];
    },
    hasListeners() {
      return subscribers.size > 0;
    },
    clear() {
      subscribers.clear();
    },
  };
}
