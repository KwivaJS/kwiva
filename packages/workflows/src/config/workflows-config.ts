// Workflows config section — `src/config/workflows.ts` (ADR-0013). Postgres
// is the only durable backend; engine clients stay sealed.

import { ValidationError } from "@kwiva/core";

export interface PostgresWorkflowConfig {
  readonly url: string;
  readonly namespaceId?: string;
  readonly schema?: string;
  readonly runMigrations?: boolean;
}

export interface WorkflowWorkerConfig {
  readonly concurrency: number;
  readonly leaseDurationMs: number;
}

export interface WorkflowsConfig {
  readonly backend: "postgres";
  readonly postgres: PostgresWorkflowConfig;
  readonly worker: WorkflowWorkerConfig;
}

export const defaultWorkflowsConfig: WorkflowsConfig = Object.freeze({
  backend: "postgres",
  postgres: Object.freeze({ url: "" }),
  worker: Object.freeze({ concurrency: 10, leaseDurationMs: 30_000 }),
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

/** Validate and fill defaults for the `workflows` config section. */
export function validateWorkflowsConfig(raw: unknown): WorkflowsConfig {
  const input = record(raw, "section");
  const backend = input["backend"] ?? defaultWorkflowsConfig.backend;
  if (backend !== "postgres") {
    throw new ValidationError('workflows.backend must be "postgres"');
  }
  const postgres = record(input["postgres"] ?? {}, "postgres");
  const worker = record(input["worker"] ?? {}, "worker");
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
    worker: {
      concurrency: positiveInteger(
        worker["concurrency"],
        "worker.concurrency",
        defaultWorkflowsConfig.worker.concurrency
      ),
      leaseDurationMs: positive(
        worker["leaseDurationMs"],
        "worker.leaseDurationMs",
        defaultWorkflowsConfig.worker.leaseDurationMs
      ),
    },
  };
}
