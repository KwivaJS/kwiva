// Per-event subscriber registry — listener name → handler set. Kept per event
// (not a module global) so each `defineEvent` const identity owns its own
// delivery; `emit` fans out to every subscriber regardless of listener name.

/** A handler invoked with an emitted payload (sync or async). */
export type EventHandlerFn<TData> = (data: TData) => unknown;

export interface SubscriberRegistry<TData> {
  /** Subscribe `handler` under `listener`; returns an unsubscribe function. */
  add(listener: string, handler: EventHandlerFn<TData>): () => void;
  /** Every subscribed handler (registration order within a listener). */
  handlers(): EventHandlerFn<TData>[];
}

/** Create an empty per-event subscriber registry. */
export function createSubscriberRegistry<TData>(): SubscriberRegistry<TData> {
  const subscribers = new Map<string, Set<EventHandlerFn<TData>>>();
  return {
    add(listener, handler) {
      let set = subscribers.get(listener);
      if (set === undefined) {
        set = new Set();
        subscribers.set(listener, set);
      }
      set.add(handler);
      return () => {
        set.delete(handler);
        if (set.size === 0) subscribers.delete(listener);
      };
    },
    handlers() {
      const out: EventHandlerFn<TData>[] = [];
      for (const set of subscribers.values()) {
        for (const handler of set) out.push(handler);
      }
      return out;
    },
  };
}
