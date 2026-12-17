// defineSubscriber — one unit subscribing to several events (Laravel
// subscriber classes, Kwiva-idiomatic). Like listeners, subscribers are inert
// until discovery mounts them, so they share the same attach contract.

import type { AppContext } from "@kwivajs/core";

import type { EventBus, MountableListener } from "../bus";
import type { KwivaEvent } from "../event/define-event";

/** One event/handler pairing (`onEvent` result). */
export interface SubscriberEntry {
  readonly event: KwivaEvent<Record<string, unknown>> | string;
  readonly handle: (data: Record<string, unknown>, source: string) => unknown;
}

/** Pair an event (or `*` pattern) with its handler. */
export function onEvent<T extends Record<string, unknown>>(
  event: KwivaEvent<T> | string,
  handle: (data: T, source: string) => unknown
): SubscriberEntry {
  return {
    event: event as KwivaEvent<Record<string, unknown>> | string,
    handle: handle as (
      data: Record<string, unknown>,
      source: string
    ) => unknown,
  };
}

export interface DefineSubscriberOptions {
  /** Routing label (default `subscriber`). */
  readonly name?: string;
  readonly events: ReadonlyArray<SubscriberEntry>;
  /** Higher priority runs first for concrete-event subscriptions. */
  readonly priority?: number;
}

/** A subscriber unit (multiple event subscriptions, one detach handle). */
export interface KwivaSubscriber extends MountableListener {
  readonly name: string;
  readonly attached: boolean;
  unsubscribe(): void;
}

/** Declare a multi-event subscriber; discovery attaches it at boot. */
export function defineSubscriber(
  options: DefineSubscriberOptions
): KwivaSubscriber {
  if (options.events.length === 0) {
    throw new TypeError("defineSubscriber requires at least one event");
  }
  const state = {
    name: options.name ?? "subscriber",
    offs: [] as Array<() => void>,
    attached: false,
  };

  function unsubscribe(): void {
    for (const off of state.offs) off();
    state.offs.length = 0;
    state.attached = false;
  }

  function attach(
    bus: EventBus,
    mount: { readonly ctx: AppContext; readonly name: string }
  ): () => void {
    if (state.attached) return unsubscribe;
    state.attached = true;
    state.name = options.name ?? mount.name;
    for (const entry of options.events) {
      if (typeof entry.event === "string") {
        state.offs.push(
          bus.onPattern(entry.event, (source, payload) =>
            entry.handle(payload, source)
          )
        );
      } else {
        state.offs.push(
          entry.event.on(state.name, (data) => entry.handle(data, state.name), {
            priority: options.priority,
          })
        );
      }
    }
    return unsubscribe;
  }

  return {
    get name() {
      return state.name;
    },
    get attached() {
      return state.attached;
    },
    attach,
    unsubscribe,
  };
}
