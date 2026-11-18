// Repository — the internal typed facade `defineModel` delegates CRUD
// through (M2 batch 2.2). App code never sees this; the Model const IS the
// repository surface.

import type { BoundModel } from "../model/define-model";
import type { FieldsRecord, InputOf, RowOf } from "../model/define-model";
import type { InstanceRow } from "../model/instance";
import { QueryBuilder } from "./builder";
import { transaction } from "../runtime";

export interface FindOptions {
  limit?: number;
  offset?: number;
}

export interface Repository<F extends FieldsRecord> {
  find(options?: FindOptions): Promise<Array<InstanceRow<F>>>;
  get(id: string): Promise<InstanceRow<F> | null>;
  getOrFail(id: string): Promise<InstanceRow<F>>;
  create(input: Partial<InputOf<F>>): Promise<InstanceRow<F>>;
  update(id: string, input: Partial<InputOf<F>>): Promise<InstanceRow<F>>;
  remove(id: string): Promise<boolean>;
  transaction<R>(fn: () => Promise<R>): Promise<R>;
}

/** Build the repository facade for a bound model. */
export function createRepository<F extends FieldsRecord>(
  bound: BoundModel
): Repository<F> {
  const root = () => new QueryBuilder<F, RowOf<F>>(bound);
  return {
    find: (options) => {
      let q = root();
      if (options?.limit !== undefined) q = q.limit(options.limit);
      if (options?.offset !== undefined) q = q.offset(options.offset);
      return q.get();
    },
    get: (id) => root().find(id),
    getOrFail: (id) => root().findOrFail(id),
    create: (input) => root().create(input),
    update: async (id, input) => {
      const row = await root().findOrFail(id);
      return row.update(input as Partial<RowOf<F>>);
    },
    remove: (id) => root().destroy(id),
    transaction: (fn) => transaction(fn),
  };
}
