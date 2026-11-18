// `db` helper — the transaction + ambient access surface services use
// (`context.db.transaction(...)`, seeders' `db.upsert(...)`).

import { getDb, transaction } from "./transaction";

export { getDb, transaction };

/**
 * Idempotent write: update the first row matching `match`, or create it.
 * Runs atomically (nested-safe). Writes stamp nothing implicitly — callers
 * (seeders) pass full values.
 */
export async function upsert(
  model: object,
  match: Record<string, unknown>,
  values: Record<string, unknown>
): Promise<unknown> {
  return transaction(async () => {
    const found = await (
      model as unknown as {
        whereRecord(r: unknown): { first(): Promise<unknown> };
      }
    )
      .whereRecord(match)
      .first();
    if (found !== undefined && found !== null) {
      return (found as { update(v: unknown): Promise<unknown> }).update({
        ...values,
        ...match,
      });
    }
    return (
      model as unknown as { create(v: unknown): Promise<unknown> }
    ).create({ ...match, ...values });
  });
}

export const db = { getDb, transaction, upsert };
