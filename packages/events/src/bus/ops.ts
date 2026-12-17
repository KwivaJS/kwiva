// Bus runtime operations — pattern listeners, deferred flushing, delivery and
// fakes. These operate on a narrow state view so the bus builder stays under
// the file-size budget.

import { afterResponse, createLogger } from "@kwivajs/core";

import type { EventEnvelope } from "../event/envelope";

import type {
  BusEnvelope,
  BusEvent,
  EventBusDriver,
  EventBusMiddleware,
  BusPatternHandler,
} from "./define-event-bus";
import { runDeferred, type DeferState } from "./defer";
import { matchesPattern } from "./pattern";

const logger = createLogger({ level: "error" });

/** Compose middleware so index 0 runs first and `terminal` runs last. */
export function chain(
  middleware: readonly EventBusMiddleware[],
  terminal: (envelope: BusEnvelope) => Promise<void>
): (envelope: BusEnvelope) => Promise<void> {
  let next = terminal;
  for (let index = middleware.length - 1; index >= 0; index -= 1) {
    const current = middleware[index];
    if (current === undefined) continue;
    const downstream = next;
    next = (envelope) => Promise.resolve(current(envelope, downstream));
  }
  return next;
}

/** One buffered emission (deferred until the enclosing block succeeds). */
export interface DeferTask {
  readonly envelope: BusEnvelope;
  readonly run: (envelope: BusEnvelope) => Promise<void>;
}

/** The slice of bus state the operations below need. */
export interface BusRuntimeState {
  readonly driver: EventBusDriver;
  readonly patterns: Map<string, Set<BusPatternHandler>>;
  readonly deferState: DeferState<DeferTask>;
  faked: Set<BusEvent> | undefined;
  readonly recorded: BusEnvelope[];
}

/** Invoke every pattern handler whose glob matches the catalog name. */
export async function invokePatterns(
  state: BusRuntimeState,
  name: string,
  payload: Record<string, unknown>,
  envelope?: EventEnvelope
): Promise<void> {
  const matching: BusPatternHandler[] = [];
  for (const [pattern, handlers] of state.patterns) {
    if (matchesPattern(pattern, name)) matching.push(...handlers);
  }
  // Isolate each handler: a failing wildcard listener must not abort the
  // emission or skip the event's own subscribers. Failures are reported, not
  // rethrown.
  const results = await Promise.allSettled(
    matching.map((handler) =>
      Promise.resolve().then(() => handler(name, payload, envelope))
    )
  );
  for (const result of results) {
    if (result.status === "rejected") {
      logger.error("Event pattern handler failed", {
        event: name,
        error:
          result.reason instanceof Error
            ? result.reason.message
            : String(result.reason),
      });
    }
  }
}

/** Deliver one emission through the configured driver. */
export async function deliver(
  state: BusRuntimeState,
  task: DeferTask
): Promise<void> {
  if (state.driver === "sync") {
    await task.run(task.envelope);
    return;
  }
  afterResponse(() => task.run(task.envelope));
}

/** Subscribe a handler to all event names matching a `*` glob. */
export function onPattern(
  state: BusRuntimeState,
  pattern: string,
  handler: BusPatternHandler
): () => void {
  let attached = state.patterns.get(pattern);
  if (attached === undefined) {
    attached = new Set();
    state.patterns.set(pattern, attached);
  }
  attached.add(handler);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    attached?.delete(handler);
    if (attached?.size === 0) state.patterns.delete(pattern);
  };
}

/** Buffer emissions until `callback` resolves, then flush them in order. */
export function defer(
  state: BusRuntimeState,
  callback: () => unknown | Promise<unknown>,
  names: readonly string[] | undefined
): Promise<unknown> {
  return runDeferred(state.deferState, names ?? null, callback, (task) =>
    deliver(state, task)
  );
}

/** Record emissions instead of delivering them. */
export function fake(
  state: BusRuntimeState,
  events: readonly BusEvent[] | undefined
): void {
  state.faked = events === undefined ? new Set() : new Set(events);
}
