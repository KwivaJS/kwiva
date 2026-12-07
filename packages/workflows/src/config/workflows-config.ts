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

export const defaultWorkflowsConfig: WorkflowsConfig = {
  backend: "postgres",
  postgres: { url: "" },
  worker: { concurrency: 10, leaseDurationMs: 30_000 },
};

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

function optionalText(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new ValidationError(`workflows.${field} must be a string`);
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
  const url = optionalText(postgres["url"], "postgres.url") ?? "";
  const namespaceId = optionalText(
    postgres["namespaceId"],
    "postgres.namespaceId"
  );
  const schema = optionalText(postgres["schema"], "postgres.schema");
  return {
    backend: "postgres",
    postgres: {
      url,
      ...(namespaceId === undefined ? {} : { namespaceId }),
      ...(schema === undefined ? {} : { schema }),
      ...(typeof postgres["runMigrations"] === "boolean"
        ? { runMigrations: postgres["runMigrations"] }
        : {}),
    },
    worker: {
      concurrency: positive(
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
