// `db` helper — the transaction + ambient access surface services use
// (`context.db.transaction(...)`, seeders' `db.upsert(...)`).

import { tenantFieldOf } from "../model/concerns/partition";
import { boundOf } from "../model/register";
import { getDb, transaction } from "./transaction";

export { getDb, transaction };

/**
 * Idempotent write: update the first row matching `match`, or create it.
 * Runs atomically (nested-safe). Writes stamp nothing implicitly — callers
 * (seeders) pass full values.
 *
 * When the model is tenant-scoped, the tenant carried by `match`/`values` is
 * part of both the lookup and the written row: an upsert can never match (and
 * overwrite) another tenant's row.
 */
export async function upsert(
  model: object,
  match: Record<string, unknown>,
  values: Record<string, unknown>
): Promise<unknown> {
  const tenant = tenantPredicate(model, match, values);
  const lookup = { ...match, ...tenant };
  return transaction(async () => {
    const found = await (
      model as unknown as {
        whereRecord(r: unknown): { first(): Promise<unknown> };
      }
    )
      .whereRecord(lookup)
      .first();
    if (found !== undefined && found !== null) {
      return (found as { update(v: unknown): Promise<unknown> }).update({
        ...values,
        ...match,
        ...tenant,
      });
    }
    return (
      model as unknown as { create(v: unknown): Promise<unknown> }
    ).create({ ...match, ...values, ...tenant });
  });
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
  return value === undefined ? {} : { [field]: value };
}

export const db = { getDb, transaction, upsert };
