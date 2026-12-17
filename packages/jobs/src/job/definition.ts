// defineJob — the background-job factory (M6, Laravel-modeled).
//
// Identity is the const reference: `const SendEmailJob = defineJob({...})`.
// Const names must end with the `Job` suffix. No string name argument.
//
// Input (when given) is a Standard Schema contract validated on dispatch
// AND before every execution attempt. Dispatch identity needs no
// serialization keys at this scope: the memory engine holds refs.

import type { ExecutionMetadata, Logger } from "@kwivajs/core";

import {
  assertFiniteNumber,
  assertFunction,
  assertIntegerAtLeast,
  assertNonEmptyString,
  assertNumberAtLeast,
  assertPositiveInteger,
} from "../config/assert";
import type { StandardSchema } from "./validation";

/** Backoff strategy between retry attempts. */
export type BackoffStrategy = "fixed" | "exponential";

/** Context carried into the handler and every middleware step. */
export interface JobExecutionContext<TInput = unknown> {
  readonly id: string;
  readonly queue: string;
  /** 1-based attempt number. */
  readonly attempt: number;
  readonly input: TInput;
  readonly logger: Logger;
  /** Context captured when the job was dispatched (tenant, actor, trace). */
  readonly metadata?: ExecutionMetadata;
  /**
   * Aborted on per-attempt timeout, worker shutdown after the grace period,
   * or an explicit cancellation. Handlers should check it and pass it to
   * cancellable I/O.
   */
  readonly signal: AbortSignal;
}

/** The `next` step of the job middleware chain. */
export type JobNext = () => Promise<unknown>;

/**
 * Job middleware: wraps execution around `next()` (Laravel job middleware
 * equivalent). Runs outermost-first in `middleware` array order.
 */
export type JobMiddleware = (
  ctx: JobExecutionContext<unknown>,
  next: JobNext
) => unknown | Promise<unknown>;

/** Context for the terminal `onSuccess` hook. */
export interface JobSuccessContext<
  TInput = unknown,
> extends JobExecutionContext<TInput> {
  readonly result: unknown;
}

/** Context for the terminal `onFailure` hook (retries exhausted). */
export interface JobFailureContext<
  TInput = unknown,
> extends JobExecutionContext<TInput> {
  readonly error: unknown;
  /** Total attempts made. */
  readonly attempts: number;
}

/** Options accepted by `defineJob`. */
export interface DefineJobOptions<TInput = unknown> {
  /** Stable durable identity used by queue envelopes (default: derived key). */
  readonly name?: string;
  /** Contract version recorded in the envelope (default `1`). */
  readonly version?: number;
  /** Standard Schema contract, validated on dispatch and before execution. */
  readonly input?: StandardSchema<unknown, TInput>;
  /** Named queue (default `'default'`). Overridable per dispatch. */
  readonly queue?: string;
  /** Total attempts including the first (default `1` = no retries). */
  readonly tries?: number;
  /** Delay strategy between attempts (default `'exponential'`). */
  readonly backoff?: BackoffStrategy;
  /** Base delay in ms (default `1000`). `backoffMs` wins over `baseMs`. */
  readonly backoffMs?: number;
  /** Alias for `backoffMs` (kept for Laravel `$backoff` familiarity). */
  readonly baseMs?: number;
  /** Upper bound for a single backoff delay in ms (default `30000`). */
  readonly maxBackoffMs?: number;
  /** Randomize delays to avoid thundering herds (default `true`). */
  readonly jitter?: boolean;
  /** Per-attempt execution timeout in ms (no timeout when undefined). */
  readonly timeoutMs?: number;
  /** Middleware wrapping execution, outermost-first. */
  readonly middleware?: ReadonlyArray<JobMiddleware>;
  /**
   * Deduplicate pending dispatches (`ShouldBeUnique`): at most one pending
   * record per resolved key; duplicates return the existing record id.
   * `ttlMs` holds the key past completion (duplicates drop until it lapses).
   */
  readonly unique?: UniqueJobOptions<TInput>;
  /** Dispatch-after-commit default for this job (per-dispatch wins). */
  readonly afterCommit?: boolean;
  /** Priority default for this job (per-dispatch wins; higher runs first). */
  readonly priority?: number;
  /**
   * Encrypt the validated input at rest when a job cipher is configured
   * (`createJobCipher`). Per-dispatch `encrypt` wins.
   */
  readonly encrypted?: boolean;
  /** Terminal hook after the final successful attempt. */
  readonly onSuccess?: (ctx: JobSuccessContext<TInput>) => void | Promise<void>;
  /** Terminal hook after retries are exhausted. */
  readonly onFailure?: (ctx: JobFailureContext<TInput>) => void | Promise<void>;
  /** The work itself. */
  readonly handler: (
    input: TInput,
    ctx: JobExecutionContext<TInput>
  ) => unknown | Promise<unknown>;
}

/** Options for `defineJob({ unique })`, generic over the job's input. */
export interface UniqueJobOptions<TInput = unknown> {
  /** Resolve the dedupe key from the (validated) input. */
  readonly key: (input: TInput) => string;
  /** Hold the key past completion in ms (duplicates drop meanwhile). */
  readonly ttlMs?: number;
}

/** A defined job. Identity is the object reference. */
export interface Job<TInput = unknown> extends JobCore {
  readonly inputSchema: StandardSchema<unknown, TInput> | undefined;
  /** Input-typed view of the core's erased unique options. */
  readonly unique: UniqueJobOptions<TInput> | undefined;
  readonly onSuccess:
    ((ctx: JobSuccessContext<TInput>) => void | Promise<void>) | undefined;
  readonly onFailure:
    ((ctx: JobFailureContext<TInput>) => void | Promise<void>) | undefined;
  readonly handler: (
    input: TInput,
    ctx: JobExecutionContext<TInput>
  ) => unknown | Promise<unknown>;
}

/** Non-generic job core (engine-facing fields shared by every `Job<T>`). */
export interface JobCore {
  readonly kind: "job";
  /** Stable durable identity, when declared. */
  readonly name: string | undefined;
  /** Contract version recorded in queue envelopes. */
  readonly version: number;
  readonly inputSchema: StandardSchema<unknown, unknown> | undefined;
  readonly queue: string;
  readonly tries: number;
  readonly backoff: BackoffStrategy;
  readonly baseDelayMs: number;
  readonly maxBackoffMs: number;
  readonly jitter: boolean;
  readonly timeoutMs: number | undefined;
  readonly middleware: ReadonlyArray<JobMiddleware>;
  /** Erased unique options (`never` input); `Job<T>` narrows the key type. */
  readonly unique: UniqueJobOptions<never> | undefined;
  readonly afterCommit: boolean;
  /** Priority override (undefined → connection priority → `0`). */
  readonly priority: number | undefined;
  /** Encrypt validated input with the configured cipher. */
  readonly encrypted: boolean;
}

/**
 * Any defined job regardless of input type. Every `Job<T>` is assignable to
 * `AnyJob` (schema is covariant to `unknown`, handler/hooks contravariant
 * from `never`). Used for queue records, chains, batches, and fakes. The
 * `never` input is an erasure artifact — execution re-validates at runtime.
 */
export interface AnyJob extends JobCore {
  readonly onSuccess:
    ((ctx: JobSuccessContext<never>) => void | Promise<void>) | undefined;
  readonly onFailure:
    ((ctx: JobFailureContext<never>) => void | Promise<void>) | undefined;
  readonly handler: (
    input: never,
    ctx: JobExecutionContext<never>
  ) => unknown | Promise<unknown>;
}

/** Define a background job (const name is the identity, ends with `Job`). */
export function defineJob<TInput = unknown>(
  options: DefineJobOptions<TInput>
): Job<TInput> {
  assertFunction(options.handler, "defineJob requires a `handler` function");
  const queue = options.queue ?? "default";
  assertNonEmptyString(queue, "defineJob `queue`");
  if (options.name !== undefined) {
    assertNonEmptyString(options.name, "defineJob `name`");
  }
  const version = options.version ?? 1;
  assertPositiveInteger(version, "defineJob `version`");
  const tries = options.tries ?? 1;
  assertIntegerAtLeast(tries, 1, "defineJob `tries`");
  const baseDelayMs = options.backoffMs ?? options.baseMs ?? 1000;
  assertNumberAtLeast(baseDelayMs, 0, "defineJob `backoffMs`");
  const maxBackoffMs = options.maxBackoffMs ?? 30_000;
  assertNumberAtLeast(maxBackoffMs, 0, "defineJob `maxBackoffMs`");
  const timeoutMs = options.timeoutMs;
  if (timeoutMs !== undefined) {
    assertPositiveInteger(timeoutMs, "defineJob `timeoutMs`");
  }
  const unique = options.unique;
  if (unique !== undefined) {
    assertFunction(unique.key, "defineJob `unique.key` must be a function");
    if (unique.ttlMs !== undefined) {
      assertPositiveInteger(unique.ttlMs, "defineJob `unique.ttlMs`");
    }
  }
  const afterCommit = options.afterCommit ?? false;
  const encrypted = options.encrypted ?? false;
  const priority = options.priority;
  if (priority !== undefined) {
    assertFiniteNumber(priority, "defineJob `priority`");
  }
  return Object.freeze({
    kind: "job" as const,
    name: options.name,
    version,
    inputSchema: options.input,
    queue,
    tries,
    backoff: options.backoff ?? "exponential",
    baseDelayMs,
    maxBackoffMs,
    jitter: options.jitter ?? true,
    timeoutMs,
    middleware: Object.freeze([...(options.middleware ?? [])]),
    unique,
    afterCommit,
    priority,
    encrypted,
    onSuccess: options.onSuccess,
    onFailure: options.onFailure,
    handler: options.handler,
  });
}
