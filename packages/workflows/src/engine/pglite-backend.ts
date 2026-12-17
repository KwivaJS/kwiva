// Embedded PGLite backend for OpenWorkflow (engine-only). The instance is
// owned by the host (the app's database); this backend only borrows it.
//
// OpenWorkflow's Postgres backend is reused as-is: migrations are mirrored for
// PGLite, then `BackendPostgres.fromPool` is handed a porsager-shaped SQL
// facade over the embedded connection (see pglite-sql.ts).

import { BackendPostgres } from "openworkflow/postgres";

import type { PgliteWorkflowConfig } from "../config";
import type { OwBackend } from "./adapter";
import { migratePglite } from "./pglite-migrations";
import { createPgliteSql, type PgliteLike } from "./pglite-sql";

/** Options for the embedded backend; the PGLite instance is injected. */
export interface PgliteBackendOptions extends PgliteWorkflowConfig {
  readonly pglite: PgliteLike;
}

/**
 * Create a durable workflow backend on the host's PGLite instance. The
 * instance stays open after `backend.stop()`: the host owns its lifecycle.
 */
export async function createPgliteBackend(
  options: PgliteBackendOptions
): Promise<OwBackend> {
  const schema = options.schema ?? "openworkflow";
  if (options.runMigrations !== false) {
    await migratePglite(options.pglite, schema);
  }
  const sql = createPgliteSql(options.pglite);
  const backend = BackendPostgres.fromPool(
    sql as unknown as Parameters<typeof BackendPostgres.fromPool>[0],
    {
      schema,
      ...(options.namespaceId === undefined
        ? {}
        : { namespaceId: options.namespaceId }),
    }
  );
  return backend;
}
