// Query processors — execution funnel, error mapping, and observation hook.

import type { Kysely } from "kysely";

import { mapDbError } from "../../dialect/kysely";
import { hydrateRow } from "../hydrate";
import { compileSelect } from "../grammars/pg";
import { scopedState } from "../globals";
import type { QueryState, ResolvedBinding } from "../compiler";

type AnyDb = Kysely<Record<string, Record<string, unknown>>>;

/** Execute with Kwiva error mapping (all terminals funnel through here). */
export async function executeMapped<T>(run: () => Promise<T>): Promise<T> {
  queryListener?.();
  try {
    return await run();
  } catch (error) {
    throw mapDbError(error);
  }
}

/**
 * Query observation hook (tests assert N+1 behavior through it; future
 * home of per-query metrics). One invocation per executed query.
 */
let queryListener: (() => void) | undefined;

/** Set (or clear) the query listener. Test-only. */
export function setQueryListener(listener: (() => void) | undefined): void {
  queryListener = listener;
}

/**
 * Run a select: compile → execute → hydrate to plain field-keyed data
 * (no instances, no eager loads). Instances + eager attach happen in the
 * builder and the relations loader.
 */
export async function runSelect(
  db: AnyDb,
  binding: ResolvedBinding,
  state: QueryState
): Promise<Array<Record<string, unknown>>> {
  return executeMapped(async () => {
    const scoped = scopedState(binding, state);
    const rows = (await compileSelect(db, binding, scoped).execute()) as Array<
      Record<string, unknown>
    >;
    return rows.map((row) => hydrateRow(binding, binding.kinds, row));
  });
}
