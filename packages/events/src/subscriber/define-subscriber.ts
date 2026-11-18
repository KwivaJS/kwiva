// defineSubscriber — one unit subscribing to several events (Laravel
// subscriber classes, Kwiva-idiomatic).
//
// `onEvent(Event, handler)` captures each pairing; `defineSubscriber` attaches
// all of them under one routing name and returns a single unsubscribe handle.
// Const names should end with `Subscriber`.

import type { EventHandler, KwivaEvent } from "../event/define-event";

/** One event/handler pairing (`onEvent` result). */
export interface SubscriberEntry {
  readonly event: KwivaEvent<Record<string, unknown>>;
  readonly handle: EventHandler<Record<string, unknown>>;
}

/** Pair an event with its handler (payload type flows from the event). */
export function onEvent<T extends Record<string, unknown>>(
  event: KwivaEvent<T>,
  handle: EventHandler<T>
): SubscriberEntry {
  return {
    event: event as unknown as KwivaEvent<Record<string, unknown>>,
    handle: handle as unknown as EventHandler<Record<string, unknown>>,
  };
}

export interface DefineSubscriberOptions {
  /** Routing label (default `subscriber`). */
  readonly name?: string;
  readonly events: ReadonlyArray<SubscriberEntry>;
}

/** A subscriber unit (multiple event subscriptions, one detach handle). */
export interface KwivaSubscriber {
  readonly name: string;
  /** Detach every subscription. Idempotent. */
  unsubscribe(): void;
}

/** Declare a multi-event subscriber; subscriptions attach immediately. */
export function defineSubscriber(
  options: DefineSubscriberOptions
): KwivaSubscriber {
  const name = options.name ?? "subscriber";
  if (options.events.length === 0) {
    throw new TypeError("defineSubscriber requires at least one event");
  }
  const unsubscribers = options.events.map((entry) =>
    entry.event.on(name, entry.handle)
  );
  let attached = true;
  return {
    name,
    unsubscribe(): void {
      if (!attached) return;
      attached = false;
      for (const unsubscribe of unsubscribers) unsubscribe();
    },
  };
}
