// Workflows config section — `src/config/workflows.ts` (ADR-0013). Two
// durable backends exist: a standalone Postgres URL, or the app's embedded
// PGLite instance (injected at init). Engine clients stay sealed.

import { ValidationError } from "@kwivajs/core";

export interface PostgresWorkflowConfig {
  readonly url: string;
  readonly namespaceId?: string;
  readonly schema?: string;
  readonly runMigrations?: boolean;
}

/** Embedded PGLite settings; the instance itself is injected at init. */
export interface PgliteWorkflowConfig {
  readonly namespaceId?: string;
  readonly schema?: string;
  readonly runMigrations?: boolean;
}

export interface WorkflowWorkerConfig {
  readonly concurrency: number;
  readonly leaseDurationMs: number;
}

export interface PostgresWorkflowsConfig {
  readonly backend: "postgres";
  readonly postgres: PostgresWorkflowConfig;
  readonly worker: WorkflowWorkerConfig;
}

export interface PgliteWorkflowsConfig {
  readonly backend: "pglite";
  readonly pglite: PgliteWorkflowConfig;
  readonly worker: WorkflowWorkerConfig;
}

export type WorkflowsConfig = PostgresWorkflowsConfig | PgliteWorkflowsConfig;

export const defaultWorkflowWorkerConfig: WorkflowWorkerConfig = Object.freeze({
  concurrency: 10,
  leaseDurationMs: 30_000,
});

/** Postgres-shaped default; PGLite configs share the worker defaults. */
export const defaultWorkflowsConfig: PostgresWorkflowsConfig = Object.freeze({
  backend: "postgres",
  postgres: Object.freeze({ url: "" }),
  worker: defaultWorkflowWorkerConfig,
});

function record(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError(`workflows.${field} must be an object`);
  }
  return value as Record<string, unknown>;
}

function positive(value: unknown, field: string, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1) {
    throw new ValidationError(`workflows.${field} must be a positive number`);
  }
  return value;
}

function positiveInteger(
  value: unknown,
  field: string,
  fallback: number
): number {
  const resolved = positive(value, field, fallback);
  if (!Number.isInteger(resolved)) {
    throw new ValidationError(`workflows.${field} must be an integer`);
  }
  return resolved;
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ValidationError(`workflows.${field} is required`);
  }
  return value;
}

function optionalText(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new ValidationError(`workflows.${field} must be a string`);
  }
  return value;
}

function optionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") {
    throw new ValidationError(`workflows.${field} must be a boolean`);
  }
  return value;
}

function workerConfig(raw: unknown): WorkflowWorkerConfig {
  const worker = record(raw, "worker");
  return {
    concurrency: positiveInteger(
      worker["concurrency"],
      "worker.concurrency",
      defaultWorkflowWorkerConfig.concurrency
    ),
    leaseDurationMs: positive(
      worker["leaseDurationMs"],
      "worker.leaseDurationMs",
      defaultWorkflowWorkerConfig.leaseDurationMs
    ),
  };
}

/** Validate and fill defaults for the `workflows` config section. */
export function validateWorkflowsConfig(raw: unknown): WorkflowsConfig {
  const input = record(raw, "section");
  const backend = input["backend"] ?? defaultWorkflowsConfig.backend;
  const worker = workerConfig(input["worker"] ?? {});
  if (backend === "pglite") {
    const pglite = record(input["pglite"] ?? {}, "pglite");
    const namespaceId = optionalText(
      pglite["namespaceId"],
      "pglite.namespaceId"
    );
    const schema = optionalText(pglite["schema"], "pglite.schema");
    const runMigrations = optionalBoolean(
      pglite["runMigrations"],
      "pglite.runMigrations"
    );
    return {
      backend: "pglite",
      pglite: {
        ...(namespaceId === undefined ? {} : { namespaceId }),
        ...(schema === undefined ? {} : { schema }),
        ...(runMigrations === undefined ? {} : { runMigrations }),
      },
      worker,
    };
  }
  if (backend !== "postgres") {
    throw new ValidationError(
      'workflows.backend must be "postgres" or "pglite"'
    );
  }
  const postgres = record(input["postgres"] ?? {}, "postgres");
  const url = requiredText(postgres["url"], "postgres.url");
  const namespaceId = optionalText(
    postgres["namespaceId"],
    "postgres.namespaceId"
  );
  const schema = optionalText(postgres["schema"], "postgres.schema");
  const runMigrations = optionalBoolean(
    postgres["runMigrations"],
    "postgres.runMigrations"
  );
  return {
    backend: "postgres",
    postgres: {
      url,
      ...(namespaceId === undefined ? {} : { namespaceId }),
      ...(schema === undefined ? {} : { schema }),
      ...(runMigrations === undefined ? {} : { runMigrations }),
    },
    worker,
  };
}
