// Job lifecycle events — framework-wide observability hooks (M6, B3).
//
// Per-job `onSuccess`/`onFailure` options stay local; these are GLOBAL:
// supervisors, metrics, and Horizon-style surfaces subscribe once.
// `executeWithRetry` emits for every path (worker, chains, batches,
// `dispatchSync`): `processing` per attempt, `retrying` before each sleep
// (backoff AND release), terminal `processed` / `failed`. `BatchCancelled`
// control flow emits nothing (a skip is not a failure).
//
// Handlers must be fast and non-throwing — a throwing handler is logged and
// never breaks job execution.

import { createLogger } from "@kwivajs/core";

import type { AnyJob } from "../job/definition";

/** Lifecycle moments `executeWithRetry` emits. */
export type JobEvent = "processing" | "retrying" | "processed" | "failed";

/** Payload for every lifecycle event. */
export interface JobEventPayload {
  readonly job: AnyJob;
  readonly id: string;
  readonly queue: string;
  /** 1-based attempt the event belongs to. */
  readonly attempt: number;
  /** Terminal result (`processed` only). */
  readonly result?: unknown;
  /** Failure (`failed` only). */
  readonly error?: unknown;
  /** Sleep before the next attempt (`retrying` only). */
  readonly delayMs?: number;
}

/** A lifecycle subscriber. */
export type JobEventHandler = (
  payload: JobEventPayload
) => void | Promise<void>;

const subscribers = new Map<JobEvent, Set<JobEventHandler>>();

/** Subscribe to a lifecycle event. Returns an unsubscribe function. */
export function onJobEvent(
  event: JobEvent,
  handler: JobEventHandler
): () => void {
  let set = subscribers.get(event);
  if (set === undefined) {
    set = new Set();
    subscribers.set(event, set);
  }
  set.add(handler);
  return () => {
    set?.delete(handler);
  };
}

/** Unsubscribe a handler (the returned closure does the same). */
export function offJobEvent(event: JobEvent, handler: JobEventHandler): void {
  subscribers.get(event)?.delete(handler);
}

/** Emit to every subscriber (internal; throwing handlers are logged). */
export async function emitJobEvent(
  event: JobEvent,
  payload: JobEventPayload
): Promise<void> {
  const set = subscribers.get(event);
  if (set === undefined || set.size === 0) return;
  for (const handler of [...set]) {
    try {
      await handler(payload);
    } catch (error: unknown) {
      createLogger().error("job event handler failed", {
        event,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/** Drop every subscriber (tests). */
export function clearJobEvents(): void {
  subscribers.clear();
}
