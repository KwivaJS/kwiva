// OpenWorkflow Postgres schema, mirrored from openworkflow@0.12.0 for
// embedded PGLite. The version table and every batch match the upstream
// migrator so a PGLite database and a Postgres database stay interchangeable.
// Only `CREATE INDEX CONCURRENTLY` is normalized to a plain `CREATE INDEX`:
// PGLite is a single connection, so concurrent builds buy nothing and can
// leave invalid indexes after a failure.
//
// Keep this list in sync when the pinned `openworkflow` version changes.

import type { PgliteLike } from "./pglite-sql";

const SCHEMA_NAME = /^[a-zA-Z_]\w*$/;
const MAX_IDENTIFIER_BYTES = 63;

/** Upstream migration batches, oldest first (one entry per schema version). */
export const OPENWORKFLOW_MIGRATIONS: readonly string[] = [
  `BEGIN;

    CREATE SCHEMA IF NOT EXISTS "openworkflow";

    CREATE TABLE IF NOT EXISTS "openworkflow"."openworkflow_migrations" (
      "version" BIGINT NOT NULL PRIMARY KEY
    );

    INSERT INTO "openworkflow"."openworkflow_migrations" ("version")
    VALUES (0)
    ON CONFLICT DO NOTHING;

    COMMIT;`,
  `BEGIN;

    CREATE TABLE IF NOT EXISTS "openworkflow"."workflow_runs" (
      "namespace_id" TEXT NOT NULL,
      "id" TEXT NOT NULL,
      --
      "workflow_name" TEXT NOT NULL,
      "version" TEXT,
      "status" TEXT NOT NULL,
      "idempotency_key" TEXT,
      "config" JSONB NOT NULL,
      "context" JSONB,
      "input" JSONB,
      "output" JSONB,
      "error" JSONB,
      -- Attempts count retries of one workflow run, not a global sequence.
      -- squawk-ignore prefer-bigint-over-int
      "attempts" INTEGER NOT NULL,
      "parent_step_attempt_namespace_id" TEXT,
      "parent_step_attempt_id" TEXT,
      "worker_id" TEXT,
      "available_at" TIMESTAMPTZ,
      "deadline_at" TIMESTAMPTZ,
      "started_at" TIMESTAMPTZ,
      "finished_at" TIMESTAMPTZ,
      "created_at" TIMESTAMPTZ NOT NULL,
      "updated_at" TIMESTAMPTZ NOT NULL,
      PRIMARY KEY ("namespace_id", "id")
    );

    CREATE TABLE IF NOT EXISTS "openworkflow"."step_attempts" (
      "namespace_id" TEXT NOT NULL,
      "id" TEXT NOT NULL,
      --
      "workflow_run_id" TEXT NOT NULL,
      "step_name" TEXT NOT NULL,
      "kind" TEXT NOT NULL,
      "status" TEXT NOT NULL,
      "config" JSONB NOT NULL,
      "context" JSONB,
      "output" JSONB,
      "error" JSONB,
      "child_workflow_run_namespace_id" TEXT,
      "child_workflow_run_id" TEXT,
      "started_at" TIMESTAMPTZ,
      "finished_at" TIMESTAMPTZ,
      "created_at" TIMESTAMPTZ NOT NULL,
      "updated_at" TIMESTAMPTZ NOT NULL,
      PRIMARY KEY ("namespace_id", "id")
    );

    INSERT INTO "openworkflow"."openworkflow_migrations" ("version")
    VALUES (1)
    ON CONFLICT DO NOTHING;
    
    COMMIT;`,
  `BEGIN;

    ALTER TABLE "openworkflow"."step_attempts"
    ADD CONSTRAINT "step_attempts_workflow_run_fk"
    FOREIGN KEY ("namespace_id", "workflow_run_id")
    REFERENCES "openworkflow"."workflow_runs" ("namespace_id", "id")
    ON DELETE CASCADE
    NOT VALID;

    ALTER TABLE "openworkflow"."workflow_runs"
    ADD CONSTRAINT "workflow_runs_parent_step_attempt_fk"
    FOREIGN KEY ("parent_step_attempt_namespace_id", "parent_step_attempt_id")
    REFERENCES "openworkflow"."step_attempts" ("namespace_id", "id")
    ON DELETE SET NULL
    NOT VALID;

    ALTER TABLE "openworkflow"."step_attempts"
    ADD CONSTRAINT "step_attempts_child_workflow_run_fk"
    FOREIGN KEY ("child_workflow_run_namespace_id", "child_workflow_run_id")
    REFERENCES "openworkflow"."workflow_runs" ("namespace_id", "id")
    ON DELETE SET NULL
    NOT VALID;

    INSERT INTO "openworkflow"."openworkflow_migrations" ("version")
    VALUES (2)
    ON CONFLICT DO NOTHING;

    COMMIT;`,
  `BEGIN;

    ALTER TABLE "openworkflow"."step_attempts"
    VALIDATE CONSTRAINT "step_attempts_workflow_run_fk";
    
    ALTER TABLE "openworkflow"."workflow_runs" VALIDATE CONSTRAINT
    "workflow_runs_parent_step_attempt_fk";

    ALTER TABLE "openworkflow"."step_attempts"
    VALIDATE CONSTRAINT "step_attempts_child_workflow_run_fk";

    INSERT INTO "openworkflow"."openworkflow_migrations" ("version")
    VALUES (3)
    ON CONFLICT DO NOTHING;

    COMMIT;`,
  `CREATE INDEX IF NOT EXISTS "workflow_runs_status_available_at_created_at_idx"
    ON "openworkflow"."workflow_runs" ("namespace_id", "status", "available_at", "created_at");

    -- statement-breakpoint
    CREATE INDEX IF NOT EXISTS "workflow_runs_workflow_name_idempotency_key_created_at_idx"
    ON "openworkflow"."workflow_runs" ("namespace_id", "workflow_name", "idempotency_key", "created_at");

    -- statement-breakpoint
    CREATE INDEX IF NOT EXISTS "workflow_runs_parent_step_idx"
    ON "openworkflow"."workflow_runs" ("parent_step_attempt_namespace_id", "parent_step_attempt_id")
    WHERE parent_step_attempt_namespace_id IS NOT NULL AND parent_step_attempt_id IS NOT NULL;

    -- statement-breakpoint
    CREATE INDEX IF NOT EXISTS "workflow_runs_created_at_desc_idx"
    ON "openworkflow"."workflow_runs" ("namespace_id", "created_at" DESC);

    -- statement-breakpoint
    CREATE INDEX IF NOT EXISTS "workflow_runs_status_created_at_desc_idx"
    ON "openworkflow"."workflow_runs" ("namespace_id", "status", "created_at" DESC);

    -- statement-breakpoint
    CREATE INDEX IF NOT EXISTS "workflow_runs_workflow_name_status_created_at_desc_idx"
    ON "openworkflow"."workflow_runs" ("namespace_id", "workflow_name", "status", "created_at" DESC);

    -- statement-breakpoint
    CREATE INDEX IF NOT EXISTS "step_attempts_workflow_run_created_at_idx"
    ON "openworkflow"."step_attempts" ("namespace_id", "workflow_run_id", "created_at");

    -- statement-breakpoint
    CREATE INDEX IF NOT EXISTS "step_attempts_workflow_run_step_name_created_at_idx"
    ON "openworkflow"."step_attempts" ("namespace_id", "workflow_run_id", "step_name", "created_at");

    -- statement-breakpoint
    CREATE INDEX IF NOT EXISTS "step_attempts_child_workflow_run_idx"
    ON "openworkflow"."step_attempts" ("child_workflow_run_namespace_id", "child_workflow_run_id")
    WHERE child_workflow_run_namespace_id IS NOT NULL AND child_workflow_run_id IS NOT NULL;

    -- statement-breakpoint
    BEGIN;

    INSERT INTO "openworkflow"."openworkflow_migrations"("version")
    VALUES (4)
    ON CONFLICT DO NOTHING;

    COMMIT;`,
  `BEGIN;

    CREATE TABLE IF NOT EXISTS "openworkflow"."workflow_signals" (
      "namespace_id" TEXT NOT NULL,
      "id" TEXT NOT NULL,
      --
      "signal" TEXT NOT NULL,
      "data" JSONB,
      "sender_idempotency_key" TEXT,
      "workflow_run_id" TEXT NOT NULL,
      "step_attempt_id" TEXT NOT NULL,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY ("namespace_id", "id")
    );

    CREATE UNIQUE INDEX IF NOT EXISTS "workflow_signals_step_attempt_idx"
    ON "openworkflow"."workflow_signals" ("namespace_id", "step_attempt_id");

    CREATE INDEX IF NOT EXISTS "workflow_signals_idempotency_idx"
    ON "openworkflow"."workflow_signals" ("namespace_id", "signal", "sender_idempotency_key")
    WHERE "sender_idempotency_key" IS NOT NULL;

    COMMIT;

    -- statement-breakpoint
    CREATE INDEX IF NOT EXISTS "step_attempts_signal_wait_idx"
    ON "openworkflow"."step_attempts" ("namespace_id", ("context"->>'signal'))
    WHERE "kind" = 'signal-wait' AND "status" = 'running';

    -- statement-breakpoint
    BEGIN;

    INSERT INTO "openworkflow"."openworkflow_migrations"("version")
    VALUES (5)
    ON CONFLICT DO NOTHING;

    COMMIT;`,
  `BEGIN;

    ALTER TABLE "openworkflow"."step_attempts"

    -- step indexes are positions within one workflow run, int is big enough
    -- squawk-ignore prefer-bigint-over-int
    ADD COLUMN "step_index" INTEGER;

    INSERT INTO "openworkflow"."openworkflow_migrations" ("version")
    VALUES (6)
    ON CONFLICT DO NOTHING;

    COMMIT;`,
  `BEGIN;
    ALTER TABLE "openworkflow"."workflow_runs"
      ADD COLUMN IF NOT EXISTS "workflow_schedule_id" TEXT;

    CREATE TABLE IF NOT EXISTS "openworkflow"."workflow_schedules" (
      "namespace_id" TEXT NOT NULL,
      "id" TEXT NOT NULL,
      --
      "workflow_name" TEXT NOT NULL,
      "input" JSONB,
      "cron" TEXT NOT NULL,
      "timezone" TEXT NOT NULL,
      "next_run_at" TIMESTAMPTZ,
      "created_at" TIMESTAMPTZ NOT NULL,
      "updated_at" TIMESTAMPTZ NOT NULL,
      PRIMARY KEY ("namespace_id", "id")
    );
    -- same transaction as new, empty table.
    -- squawk-ignore require-concurrent-index-creation
    CREATE INDEX IF NOT EXISTS "workflow_schedules_due_idx"
      ON "openworkflow"."workflow_schedules" ("namespace_id", "next_run_at", "id")
      WHERE "next_run_at" IS NOT NULL;
    -- same transaction as new, empty table.
    -- squawk-ignore require-concurrent-index-creation
    CREATE INDEX IF NOT EXISTS "workflow_schedules_created_at_idx"
      ON "openworkflow"."workflow_schedules" ("namespace_id", "created_at", "id");

    INSERT INTO "openworkflow"."openworkflow_migrations" ("version")
    VALUES (7) ON CONFLICT DO NOTHING;
    COMMIT;`,
];

function assertSchemaName(schema: string): void {
  if (
    !SCHEMA_NAME.test(schema) ||
    new TextEncoder().encode(schema).length > MAX_IDENTIFIER_BYTES
  ) {
    throw new Error(
      `Invalid schema name "${schema}". Use a Postgres identifier (letters, numbers, underscores; cannot start with a number).`
    );
  }
}

/** Apply pending OpenWorkflow migrations to an embedded PGLite database. */
export async function migratePglite(
  pglite: PgliteLike,
  schema: string
): Promise<void> {
  assertSchemaName(schema);
  const quoted = `"${schema}"`;
  const existing = await pglite.query<{ exists: boolean }>(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = $1 AND table_name = 'openworkflow_migrations'
    ) AS "exists"`,
    [schema]
  );
  let version = -1;
  if (existing.rows[0]?.exists === true) {
    const current = await pglite.query<{ version: number | string | null }>(
      `SELECT MAX("version") AS "version" FROM ${quoted}."openworkflow_migrations"`
    );
    version = Number(current.rows[0]?.version ?? -1);
  }
  const pending = OPENWORKFLOW_MIGRATIONS.slice(version + 1).flatMap((sql) =>
    sql.split("-- statement-breakpoint")
  );
  for (const statement of pending) {
    await pglite.exec(statement);
  }
}
