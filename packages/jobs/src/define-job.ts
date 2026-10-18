// defineJob — the background-job factory (M6, Laravel-modeled).
//
// Identity is the const reference: `const SendEmailJob = defineJob({...})`.
// Const names must end with the `Job` suffix. No string name argument.
//
// Input (when given) is a Standard Schema contract validated on dispatch
// AND before every execution attempt. Dispatch identity needs no
// serialization keys at this scope: the memory engine holds refs.

import { ValidationError, error } from "@kwiva/core";
import type { Logger } from "@kwiva/core";
import { createLogger } from "@kwiva/core";

// ---------------------------------------------------------------------------
// Standard Schema (structural seam — shape only, no dependency; Rule 2)
// ---------------------------------------------------------------------------

/** A single validation issue in Standard Schema shape. */
export interface StandardIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey>;
}

/** The Standard Schema result union. */
export type StandardResult<T> =
  { readonly value: T } | { readonly issues: ReadonlyArray<StandardIssue> };

/**
 * Minimal structural Standard Schema contract. Any schema library
 * implementing `~standard` (e.g. Valibot via `@kwiva/http`'s `v`) satisfies
 * this interface without `@kwiva/jobs` depending on it.
 *
 * `validate` returns `unknown` (the same seam `@kwiva/http` uses): schema
 * libraries pin their own result unions, and a stricter signature here makes
 * real schemas unassignable (valibot's `StandardIssue.path` is wider than the
 * shape-only `StandardIssue` above). `validateJobInput` narrows the result.
 */
export interface StandardSchema<TInput = unknown, TOutput = TInput> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    validate(value: unknown): unknown;
  };
}

// ---------------------------------------------------------------------------
// Job model
// ---------------------------------------------------------------------------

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
  readonly unique?: UniqueJobOptions;
  /** Dispatch-after-commit default for this job (per-dispatch wins). */
  readonly afterCommit?: boolean;
  /** Priority default for this job (per-dispatch wins; higher runs first). */
  readonly priority?: number;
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

/** Options for `defineJob({ unique })`. */
export interface UniqueJobOptions {
  /** Resolve the dedupe key from the (validated) input. */
  readonly key: (input: unknown) => string;
  /** Hold the key past completion in ms (duplicates drop meanwhile). */
  readonly ttlMs?: number;
}

/** A defined job. Identity is the object reference. */
export interface Job<TInput = unknown> extends JobCore {
  readonly inputSchema: StandardSchema<unknown, TInput> | undefined;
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
  readonly inputSchema: StandardSchema<unknown, unknown> | undefined;
  readonly queue: string;
  readonly tries: number;
  readonly backoff: BackoffStrategy;
  readonly baseDelayMs: number;
  readonly maxBackoffMs: number;
  readonly jitter: boolean;
  readonly timeoutMs: number | undefined;
  readonly middleware: ReadonlyArray<JobMiddleware>;
  readonly unique: UniqueJobOptions | undefined;
  readonly afterCommit: boolean;
  /** Priority override (undefined → connection priority → `0`). */
  readonly priority: number | undefined;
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
  if (typeof options.handler !== "function") {
    throw new TypeError("defineJob requires a `handler` function");
  }
  const queue = options.queue ?? "default";
  if (queue.length === 0) {
    throw new TypeError("defineJob `queue` must be a non-empty string");
  }
  const tries = options.tries ?? 1;
  if (!Number.isInteger(tries) || tries < 1) {
    throw new TypeError(
      `defineJob \`tries\` must be an integer >= 1, got ${String(tries)}`
    );
  }
  const baseDelayMs = options.backoffMs ?? options.baseMs ?? 1000;
  if (!Number.isFinite(baseDelayMs) || baseDelayMs < 0) {
    throw new TypeError(
      `defineJob \`backoffMs\` must be a number >= 0, got ${String(baseDelayMs)}`
    );
  }
  const maxBackoffMs = options.maxBackoffMs ?? 30_000;
  if (!Number.isFinite(maxBackoffMs) || maxBackoffMs < 0) {
    throw new TypeError(
      `defineJob \`maxBackoffMs\` must be a number >= 0, got ${String(maxBackoffMs)}`
    );
  }
  const timeoutMs = options.timeoutMs;
  if (
    timeoutMs !== undefined &&
    (!Number.isInteger(timeoutMs) || timeoutMs <= 0)
  ) {
    throw new TypeError(
      `defineJob \`timeoutMs\` must be a positive integer, got ${String(timeoutMs)}`
    );
  }
  const unique = options.unique;
  if (unique !== undefined) {
    if (typeof unique.key !== "function") {
      throw new TypeError("defineJob `unique.key` must be a function");
    }
    if (
      unique.ttlMs !== undefined &&
      (!Number.isInteger(unique.ttlMs) || unique.ttlMs <= 0)
    ) {
      throw new TypeError(
        `defineJob \`unique.ttlMs\` must be a positive integer, got ${String(unique.ttlMs)}`
      );
    }
  }
  const afterCommit = options.afterCommit ?? false;
  const priority = options.priority;
  if (priority !== undefined && !Number.isFinite(priority)) {
    throw new TypeError(
      `defineJob \`priority\` must be a finite number, got ${String(priority)}`
    );
  }
  return Object.freeze({
    kind: "job" as const,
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
    onSuccess: options.onSuccess,
    onFailure: options.onFailure,
    handler: options.handler,
  });
}

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

/**
 * Validate raw input against the job's schema. Returns the (possibly
 * coerced) output. Throws `ValidationError` on failure. Jobs without a
 * schema pass input through untouched.
 */
export async function validateJobInput<TInput>(
  job: Job<TInput>,
  raw: unknown
): Promise<TInput>;
export async function validateJobInput(
  job: AnyJob,
  raw: unknown
): Promise<unknown>;
export async function validateJobInput(
  job: AnyJob,
  raw: unknown
): Promise<unknown> {
  if (job.inputSchema === undefined) return raw;
  const result = (await job.inputSchema["~standard"].validate(raw)) as
    | { readonly value: unknown }
    | { readonly issues: ReadonlyArray<{ readonly message: string }> };
  if ("issues" in result) {
    const messages = result.issues.map((issue) => issue.message).join("; ");
    throw new ValidationError(
      `job input validation failed: ${messages || "invalid input"}`
    );
  }
  return result.value;
}

// ---------------------------------------------------------------------------
// Backoff
// ---------------------------------------------------------------------------

/**
 * Delay in ms before the retry following `failedAttempt` (1-based).
 * Exponential: `base * 2^(failedAttempt-1)`, capped at `maxBackoffMs`.
 * Jitter (default on): `capped * (0.5 + random()*0.5)`.
 */
export function computeBackoffDelay(
  job: AnyJob,
  failedAttempt: number,
  random: () => number = Math.random
): number {
  const base =
    job.backoff === "fixed"
      ? job.baseDelayMs
      : job.baseDelayMs * 2 ** (failedAttempt - 1);
  const capped = Math.min(base, job.maxBackoffMs);
  if (!job.jitter) return capped;
  return Math.floor(capped * (0.5 + random() * 0.5));
}

// ---------------------------------------------------------------------------
// Single-attempt execution
// ---------------------------------------------------------------------------

/** Reference to one execution attempt (input resolved separately). */
export interface JobRunRef {
  readonly id: string;
  readonly queue: string;
  readonly attempt: number;
  readonly logger?: Logger;
}

function timeoutAfter(ms: number): {
  promise: Promise<never>;
  cancel: () => void;
} {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(error("INTERNAL", `job timed out after ${String(ms)}ms`));
    }, ms);
  });
  return {
    promise,
    cancel: () => {
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}

/**
 * Run ONE attempt: validate input, run the middleware chain around the
 * handler, enforce `timeoutMs` (race — the handler promise is abandoned, not
 * cancelled, on timeout). Throws on validation, middleware, handler, or
 * timeout failure.
 */
export async function executeJobOnce<TInput>(
  job: Job<TInput>,
  rawInput: unknown,
  ref: JobRunRef
): Promise<unknown>;
export async function executeJobOnce(
  job: AnyJob,
  rawInput: unknown,
  ref: JobRunRef
): Promise<unknown>;
export async function executeJobOnce(
  job: AnyJob,
  rawInput: unknown,
  ref: JobRunRef
): Promise<unknown> {
  const logger = ref.logger ?? createLogger();
  const input = (await validateJobInput(job, rawInput)) as never;
  const ctx: JobExecutionContext<never> = {
    id: ref.id,
    queue: ref.queue,
    attempt: ref.attempt,
    input,
    logger,
  };
  const invoke = async (index: number): Promise<unknown> => {
    const middleware = job.middleware[index];
    if (middleware === undefined) {
      const pending = Promise.resolve().then(() => job.handler(input, ctx));
      if (job.timeoutMs === undefined) return pending;
      const guard = timeoutAfter(job.timeoutMs);
      try {
        return await Promise.race([pending, guard.promise]);
      } finally {
        guard.cancel();
      }
    }
    return (await middleware(ctx as JobExecutionContext<unknown>, () =>
      invoke(index + 1)
    )) as unknown;
  };
  return invoke(0);
}
