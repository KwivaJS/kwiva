// Event envelope — the serializable identity of one emission.
//
// The payload is the domain data; the envelope is everything a consumer needs
// to deduplicate, trace, version and audit it. It is additive to the existing
// `defineEvent` contract: direct `emit(data)` calls without a bus still work,
// and handlers that ignore the second argument are unchanged.

import {
  captureExecutionMetadata,
  type ExecutionMetadata,
} from "@kwivajs/core";

/** What sort of fact the event represents. */
export type EventKind = "domain" | "integration" | "application";

/** One emission with identity, metadata and version. */
export interface EventEnvelope<
  T extends Record<string, unknown> = Record<string, unknown>,
> {
  /** Unique per emission (stable across retries and redelivery). */
  readonly id: string;
  /** Catalog/contract name. */
  readonly name: string;
  /** Contract version, starting at 1. */
  readonly version: number;
  readonly kind: EventKind;
  /** ISO-8601 time the fact occurred. */
  readonly occurredAt: string;
  /** Producing package or app, when declared. */
  readonly source?: string;
  /** Captured boundary context (tenant, actor, correlation, trace...). */
  readonly metadata: ExecutionMetadata;
  /** Delivery attempt, starting at 1. */
  readonly attempt: number;
  readonly payload: T;
}

/** Inputs accepted when building an envelope. */
export interface EventEnvelopeInit {
  readonly name: string;
  readonly version?: number;
  readonly kind?: EventKind;
  readonly source?: string;
  readonly attempt?: number;
  readonly id?: string;
  readonly occurredAt?: string;
  /** Extra metadata merged over the captured ambient context. */
  readonly metadata?: Partial<ExecutionMetadata>;
}

/** Build a frozen envelope, capturing the ambient execution context. */
export function createEventEnvelope<T extends Record<string, unknown>>(
  init: EventEnvelopeInit,
  payload: T
): EventEnvelope<T> {
  return Object.freeze({
    id: init.id ?? crypto.randomUUID(),
    name: init.name,
    version: init.version ?? 1,
    kind: init.kind ?? "domain",
    occurredAt: init.occurredAt ?? new Date().toISOString(),
    ...(init.source === undefined ? {} : { source: init.source }),
    metadata: Object.freeze(captureExecutionMetadata(init.metadata)),
    attempt: init.attempt ?? 1,
    payload,
  });
}
