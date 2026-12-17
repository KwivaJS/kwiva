// `db` helper — the transaction + ambient access surface services use
// (`context.db.transaction(...)`, seeders' `db.upsert(...)`).

import { KwivaError } from "@kwivajs/core";

import { tenantFieldOf } from "../model/concerns/partition";
import { boundOf } from "../model/register";
import { getDb, transaction } from "./transaction";

export { getDb, transaction };

interface Findable {
  whereRecord(r: unknown): { first(): Promise<unknown> };
}

interface Updatable {
  update(v: unknown): Promise<unknown>;
}

interface Creatable {
  create(v: unknown): Promise<unknown>;
}

/**
 * Idempotent write: update the first row matching `match`, or create it.
 * Runs atomically (nested-safe). Writes stamp nothing implicitly — callers
 * (seeders) pass full values.
 *
 * When the model is tenant-scoped, the tenant carried by `match`/`values` is
 * part of both the lookup and the written row: an upsert can never match (and
 * overwrite) another tenant's row. If neither carries the tenant field, the
 * upsert throws instead of falling back to an unscoped lookup.
 *
 * Race-safe: the create runs in a savepoint, so a unique violation (two
 * callers both missed) rolls back only the insert instead of aborting the
 * outer transaction; the loser then re-runs the lookup and updates the row
 * the winner wrote.
 */
export async function upsert(
  model: object,
  match: Record<string, unknown>,
  values: Record<string, unknown>
): Promise<unknown> {
  const tenant = tenantPredicate(model, match, values);
  const lookup = { ...match, ...tenant };
  const write = { ...values, ...match, ...tenant };
  return transaction(async () => {
    const found = await first(model, lookup);
    if (found !== undefined && found !== null) return update(found, write);
    try {
      return await transaction(async () =>
        (model as unknown as Creatable).create({
          ...match,
          ...values,
          ...tenant,
        })
      );
    } catch (error) {
      if (!isConflict(error)) throw error;
      const raced = await first(model, lookup);
      if (raced === undefined || raced === null) throw error;
      return update(raced, write);
    }
  });
}

function first(
  model: object,
  lookup: Record<string, unknown>
): Promise<unknown> {
  return (model as unknown as Findable).whereRecord(lookup).first();
}

function update(
  found: unknown,
  values: Record<string, unknown>
): Promise<unknown> {
  return (found as Updatable).update(values);
}

/** A unique violation mapped by `mapDbError` (the only error we race-retry). */
function isConflict(error: unknown): boolean {
  return error instanceof KwivaError && error.code === "CONFLICT";
}

/** The tenant predicate for a model, resolved from match or values. */
function tenantPredicate(
  model: object,
  match: Record<string, unknown>,
  values: Record<string, unknown>
): Record<string, unknown> {
  const bound = boundOf(model);
  if (bound === undefined) return {};
  const field = tenantFieldOf(bound.ir);
  if (field === undefined) return {};
  const column = bound.ir.fields[field]?.column ?? field;
  const value =
    match[field] ?? match[column] ?? values[field] ?? values[column];
  if (value === undefined) {
    throw new KwivaError(
      "VALIDATION",
      `upsert on a tenant-scoped model requires "${field}" in match or values`
    );
  }
  return { [field]: value };
}

export const db = { getDb, transaction, upsert };
