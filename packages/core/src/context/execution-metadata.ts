// Execution metadata — the context that must travel with background work.
//
// Captured synchronously at a boundary (HTTP request, CLI command) from the
// ambient scopes, then carried as DATA into events, jobs and workflow runs.
// Consumers re-authorize tenant/actor; metadata is never authority.
//
// This module owns only the shape, capture and an ALS scope. Wiring into
// events/jobs/workflows is intentionally separate so the packages can adopt
// it without a shared execution engine.

import { createAsyncLocalStorage } from "./async-storage";
import { currentAuth } from "./auth-als";
import { currentRequest } from "./request-als";
import { currentTenant } from "./tenant-als";

/** Who caused the work: a user, a service, or the system itself. */
export interface ExecutionActor {
  readonly id: string;
  readonly type: "user" | "service" | "system";
}

/** Serializable context carried by events, jobs and workflow runs. */
export interface ExecutionMetadata {
  /** Resolved tenant routing id at capture time. */
  readonly tenantId?: string;
  /** Initiating identity. */
  readonly actor?: ExecutionActor;
  /** Ties related work across boundaries. */
  readonly correlationId?: string;
  /** Id of the event/command that caused this work. */
  readonly causationId?: string;
  /** W3C trace id (from `traceparent` when present). */
  readonly traceId?: string;
  /** Request id, when the boundary provided one. */
  readonly requestId?: string;
}

const storage = createAsyncLocalStorage<ExecutionMetadata>();

const TRACEPARENT = /^[0-9a-f]{2}-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/i;

/** Extract the trace id from a W3C `traceparent` header, or undefined. */
export function traceIdFromTraceparent(
  value: string | null | undefined
): string | undefined {
  if (value === null || value === undefined) return undefined;
  return TRACEPARENT.exec(value.trim())?.[1];
}

function actorFromAuth(): ExecutionActor | undefined {
  const user = currentAuth()?.user;
  if (user === undefined || user === null) return undefined;
  return { id: user.id, type: "user" };
}

/** Drop undefined fields so the serialized shape stays minimal. */
function compact(metadata: ExecutionMetadata): ExecutionMetadata {
  const entries = Object.entries(metadata).filter(
    ([, value]) => value !== undefined
  );
  return Object.freeze(
    Object.fromEntries(entries) as unknown as ExecutionMetadata
  );
}

/**
 * Snapshot the current boundary context. `overrides` win field-by-field
 * (for example a service actor or a causation id).
 */
export function captureExecutionMetadata(
  overrides: Partial<ExecutionMetadata> = {}
): ExecutionMetadata {
  const request = currentRequest();
  const requestId = request?.headers.get("x-request-id") ?? undefined;
  const correlationId = request?.headers.get("x-correlation-id") ?? requestId;
  const traceId = traceIdFromTraceparent(request?.headers.get("traceparent"));
  const tenantId = currentTenant()?.tenantId;
  const actor = actorFromAuth();

  return compact({
    ...(tenantId === undefined ? {} : { tenantId }),
    ...(actor === undefined ? {} : { actor }),
    ...(correlationId === undefined ? {} : { correlationId }),
    ...(traceId === undefined ? {} : { traceId }),
    ...(requestId === undefined ? {} : { requestId }),
    ...overrides,
  });
}

/** Run `fn` with `metadata` visible to `currentExecutionMetadata()`. */
export function runWithExecutionMetadata<T>(
  metadata: ExecutionMetadata,
  fn: () => T
): T {
  return storage.run(metadata, fn);
}

/** The ambient execution metadata, if a scope is active. */
export function currentExecutionMetadata(): ExecutionMetadata | undefined {
  return storage.getStore();
}
