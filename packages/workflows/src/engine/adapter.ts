// Sealed OpenWorkflow engine boundary (ADR-0009). No other package imports
// `openworkflow` or its subpaths; Kwiva-facing modules import this adapter.

import { ValidationError, type Logger as KwivaLogger } from "@kwivajs/core";
import {
  OpenWorkflow,
  Worker,
  type Logger as OwLogger,
  type RetryPolicy,
  type Workflow,
} from "openworkflow";
import type {
  Backend as OwBackend,
  JsonValue as OwJsonValue,
} from "openworkflow/backend";
import { BackendPostgres } from "openworkflow/postgres";

import type { WorkflowsConfig } from "../config";
import { createPgliteBackend } from "./pglite-backend";
import type { PgliteLike } from "./pglite-sql";

export type OwClient = OpenWorkflow;
export type OwWorker = Worker;
export type { OwBackend, OwJsonValue };
export type OwWorkflow<I = unknown, O = unknown, R = I> = Workflow<I, O, R>;
export type OwSpec<I = unknown, O = unknown, R = I> = OwWorkflow<
  I,
  O,
  R
>["spec"];
export type OwFn<I = unknown, O = unknown, R = I> = OwWorkflow<I, O, R>["fn"];
export type OwParams<I = unknown> = Parameters<OwFn<I, unknown, unknown>>[0];
export type OwStep = OwParams["step"];
export type OwRunMeta = OwParams["run"];
export type OwRunOptions = NonNullable<
  Parameters<OpenWorkflow["runWorkflow"]>[2]
>;
export type OwHandle = Awaited<ReturnType<OpenWorkflow["runWorkflow"]>>;
export type OwRunRecord = OwHandle["workflowRun"];
export type { RetryPolicy };
export type OwScheduleOptions = NonNullable<
  Parameters<OpenWorkflow["scheduleWorkflow"]>[2]
>;
export type OwSchedule = Awaited<ReturnType<OpenWorkflow["scheduleWorkflow"]>>;

export interface WorkerOptions {
  readonly backend: OwBackend;
  readonly workflows: ReadonlyArray<OwWorkflow>;
  readonly concurrency?: number;
  readonly leaseDurationMs?: number;
  readonly logger?: KwivaLogger;
}

/** Kwiva-facing pieces used to build an engine spec (casts stay sealed here). */
export interface WorkflowSpecOptions {
  readonly name: string;
  readonly version?: string;
  readonly schema?: unknown;
  readonly retryPolicy?: Partial<RetryPolicy>;
  readonly schedules?: ReadonlyArray<unknown>;
}

/** Adapt a Kwiva workflow declaration to the engine's spec shape. */
export function createWorkflowSpec<Input, Output, RawInput>(
  options: WorkflowSpecOptions
): OwSpec<Input, Output, RawInput> {
  const spec: Record<string, unknown> = { name: options.name };
  if (options.version !== undefined) spec.version = options.version;
  if (options.schema !== undefined) spec.schema = options.schema;
  if (options.retryPolicy !== undefined) spec.retryPolicy = options.retryPolicy;
  if (options.schedules !== undefined) spec.schedules = options.schedules;
  return spec as unknown as OwSpec<Input, Output, RawInput>;
}

/** The engine run handle projected onto Kwiva's public handle shape. */
export interface AdaptedWorkflowHandle<Output> {
  readonly workflowRun: OwRunRecord;
  result(options?: { timeoutMs?: number }): Promise<Output>;
  cancel(): Promise<void>;
}

/** Adapt an engine run handle to the Kwiva-facing handle contract. */
export function adaptWorkflowHandle<Output>(
  handle: OwHandle
): AdaptedWorkflowHandle<Output> {
  return handle as unknown as AdaptedWorkflowHandle<Output>;
}

/** Create the durable backend for the configured engine. */
export async function createBackend(
  config: WorkflowsConfig,
  pglite?: PgliteLike
): Promise<OwBackend> {
  if (config.backend === "pglite") {
    if (pglite === undefined) {
      throw new ValidationError(
        "workflows: the pglite backend needs a PGLite instance (pass pglite to initWorkflows)"
      );
    }
    return createPgliteBackend({ pglite, ...config.pglite });
  }
  if (config.postgres.url.length === 0) {
    throw new ValidationError("workflows.postgres.url is required");
  }
  // Preflight the optional peer so a misconfigured app fails at setup, not
  // halfway through a workflow run.
  await import("postgres");
  return BackendPostgres.connect(config.postgres.url, {
    ...(config.postgres.namespaceId === undefined
      ? {}
      : { namespaceId: config.postgres.namespaceId }),
    ...(config.postgres.schema === undefined
      ? {}
      : { schema: config.postgres.schema }),
    ...(config.postgres.runMigrations === undefined
      ? {}
      : { runMigrations: config.postgres.runMigrations }),
  });
}

/** Create the workflow client bound to a backend. */
export function createClient(
  backend: OwBackend,
  logger?: KwivaLogger
): OwClient {
  const options = {
    backend,
    ...(logger === undefined ? {} : { logger: toOpenWorkflowLogger(logger) }),
  };
  return new OpenWorkflow(options);
}

/** Create a worker; `start()` and `stop()` are controlled by the runtime. */
export function createWorker(options: WorkerOptions): OwWorker {
  return new Worker({
    backend: options.backend,
    workflows: [...options.workflows] as OwWorkflow[],
    ...(options.concurrency === undefined
      ? {}
      : { concurrency: options.concurrency }),
    ...(options.leaseDurationMs === undefined
      ? {}
      : { leaseDurationMs: options.leaseDurationMs }),
    ...(options.logger === undefined
      ? {}
      : { logger: toOpenWorkflowLogger(options.logger) }),
  });
}

/** Bridge Kwiva's structured logger to OpenWorkflow's console-shaped logger. */
export function toOpenWorkflowLogger(logger: KwivaLogger): OwLogger {
  const emit = (
    level: "info" | "warn" | "error",
    message: string,
    args: unknown[]
  ): void => {
    const data = args.length === 0 ? undefined : { args };
    if (level === "info") logger.info(message, data);
    else if (level === "warn") logger.warn(message, data);
    else logger.error(message, data);
  };
  return {
    debug: () => undefined,
    info: (message, ...args) => emit("info", message, args),
    warn: (message, ...args) => emit("warn", message, args),
    error: (message, ...args) => emit("error", message, args),
  };
}
