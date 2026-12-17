// Read/terminal actions — fetch, find, first, create-by-record, insert, destroy.

import { KwivaError, NotFoundError } from "@kwiva/core";

import { getDb, transaction } from "../../runtime";
import type { InputOf, RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import {
  createInstance,
  filterInput,
  prepareWrite,
  stampDefaults,
  type InstanceRow,
} from "../../model/instance";
import { applyReadCasts } from "../../model/casts";
import { fireHooks } from "../../model/hooks";
import { primaryKeyField, tenantFieldOf } from "../../model/concerns/partition";
import { loadWith } from "../../relations/planner";
import { QueryBuilder } from "../builder";
import {
  executeMapped,
  compileSelect,
  resolveBinding,
  runSelect,
} from "../compiler";
import { scopedState } from "../globals";
import { hydrateRow } from "../hydrate";
import { errorCodeOf, modelOf, stateOf, toDriver } from "../state";

/** Re-key `withCount`/`withAggregate` aliases to their camelCase keys. */
function applyCounts(
  rows: Array<Record<string, unknown>>,
  counts: import("../compiler").CountSpec[] | undefined
): void {
  if (counts === undefined || counts.length === 0) return;
  for (const row of rows) {
    for (const count of counts) {
      const value = row[count.column];
      if (value === undefined) continue;
      delete row[count.column];
      row[count.key] =
        count.agg.fn === "min" || count.agg.fn === "max"
          ? value
          : Number(value);
    }
  }
}

/**
 * Create, retrying a concurrent unique violation as a lookup: two callers that
 * both missed the row race on the insert; the loser returns the winner's row.
 * The create runs in a savepoint so the violation does not abort the caller's
 * transaction.
 */
async function createOrRace(
  qb: QueryBuilder<any>,
  lookup: Record<string, unknown>,
  data: InputOf<any>
): Promise<InstanceRow<any>> {
  try {
    return await transaction(() => qb.create(data));
  } catch (error) {
    if (!(error instanceof KwivaError) || error.code !== "CONFLICT")
      throw error;
    const raced = await qb.clone().whereRecord(lookup).first();
    if (raced !== null) return raced;
    throw error;
  }
}

/** Length-aware page: rows plus the total and page math. */
export interface PaginatedResult<F extends FieldsRecord, R = RowOf<F>> {
  data: Array<InstanceRow<F, R>>;
  total: number;
  page: number;
  perPage: number;
  lastPage: number;
  hasMore: boolean;
}

export interface ReadMethods<F extends FieldsRecord, R = RowOf<F>> {
  all(): Promise<Array<InstanceRow<F, R>>>;
  get(): Promise<Array<InstanceRow<F, R>>>;
  paginate(page?: number, perPage?: number): Promise<PaginatedResult<F, R>>;
  first(): Promise<InstanceRow<F, R> | null>;
  firstOrFail(): Promise<InstanceRow<F, R>>;
  find(id: string): Promise<InstanceRow<F, R> | null>;
  findOrFail(id: string): Promise<InstanceRow<F, R>>;
  findMany(ids: string[]): Promise<Array<InstanceRow<F, R>>>;
  firstOrCreate(
    match: Partial<InputOf<F>>,
    extra?: Partial<InputOf<F>>
  ): Promise<InstanceRow<F, R>>;
  firstOrNew(
    match: Partial<InputOf<F>>,
    extra?: Partial<InputOf<F>>
  ): Promise<InstanceRow<F, R>>;
  updateOrCreate(
    match: Partial<InputOf<F>>,
    values: Partial<InputOf<F>>
  ): Promise<InstanceRow<F, R>>;
  create(input: InputOf<F>): Promise<InstanceRow<F, R>>;
  insert(rows: Array<Partial<InputOf<F>>>): Promise<void>;
  destroy(id: string): Promise<boolean>;
  exists(): Promise<boolean>;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const readMethods: ReadMethods<any> = {
  async all(this: QueryBuilder<any>): Promise<Array<InstanceRow<any>>> {
    return this.get();
  },

  async get(this: QueryBuilder<any>): Promise<Array<InstanceRow<any>>> {
    const bound = modelOf(this);
    const binding = resolveBinding(bound);
    const state = stateOf(this);
    const rows = await runSelect(getDb(), binding, state);
    applyCounts(rows, state.withCounts);
    const instances = rows.map((row) =>
      createInstance(bound, row, true)
    ) as Array<InstanceRow<any>>;
    if (state.withs.length > 0) {
      await loadWith(
        bound,
        instances as Array<Record<string, unknown>>,
        state.withs,
        state.tenantId,
        (target, data) => createInstance(target, data, true)
      );
    }
    return instances;
  },

  async paginate(
    this: QueryBuilder<any>,
    page = 1,
    perPage = 15
  ): Promise<PaginatedResult<any>> {
    if (!Number.isInteger(page) || page < 1)
      throw new Error("paginate: page must be a positive integer");
    if (!Number.isInteger(perPage) || perPage < 1)
      throw new Error("paginate: perPage must be a positive integer");
    const total = await this.clone().count();
    const data = await this.clone()
      .limit(perPage)
      .offset((page - 1) * perPage)
      .get();
    const lastPage = Math.max(1, Math.ceil(total / perPage));
    return { data, total, page, perPage, lastPage, hasMore: page < lastPage };
  },

  async first(this: QueryBuilder<any>): Promise<InstanceRow<any> | null> {
    const rows = await this.clone().limit(1).get();
    return rows[0] ?? null;
  },

  async firstOrFail(this: QueryBuilder<any>): Promise<InstanceRow<any>> {
    const row = await this.first();
    if (row === null) throw new NotFoundError("No record found");
    return row;
  },

  async find(
    this: QueryBuilder<any>,
    id: string
  ): Promise<InstanceRow<any> | null> {
    const pk = primaryKeyField(modelOf(this).ir);
    try {
      return await this.clone()
        .where(pk as never, id as never)
        .first();
    } catch (error) {
      // Malformed PK literals (e.g. non-uuid `id`) are indistinguishable
      // from missing rows — return null instead of a driver syntax error.
      if (errorCodeOf(error) === "22P02") return null;
      throw error;
    }
  },

  async findOrFail(
    this: QueryBuilder<any>,
    id: string
  ): Promise<InstanceRow<any>> {
    const row = await this.find(id);
    if (row === null) throw new NotFoundError("No record found");
    return row;
  },

  async findMany(
    this: QueryBuilder<any>,
    ids: string[]
  ): Promise<Array<InstanceRow<any>>> {
    const pk = primaryKeyField(modelOf(this).ir);
    return this.clone()
      .whereIn(pk as never, ids as never)
      .get();
  },

  async firstOrCreate(
    this: QueryBuilder<any>,
    match: Partial<InputOf<any>>,
    extra: Partial<InputOf<any>> = {}
  ): Promise<InstanceRow<any>> {
    const lookup = match as Record<string, unknown>;
    return transaction(async () => {
      const found = await this.clone().whereRecord(lookup).first();
      if (found !== null) return found;
      return createOrRace(this, lookup, {
        ...match,
        ...extra,
      } as InputOf<any>);
    });
  },

  async firstOrNew(
    this: QueryBuilder<any>,
    match: Partial<InputOf<any>>,
    extra: Partial<InputOf<any>> = {}
  ): Promise<InstanceRow<any>> {
    const found = await this.clone()
      .whereRecord(match as Record<string, unknown>)
      .first();
    if (found !== null) return found;
    const bound = modelOf(this);
    // No prepareWrite here: `save()` runs the write pipeline exactly once.
    const data = filterInput(bound, {
      ...match,
      ...extra,
    } as Record<string, unknown>);
    return createInstance(bound, data, false) as unknown as InstanceRow<any>;
  },

  async updateOrCreate(
    this: QueryBuilder<any>,
    match: Partial<InputOf<any>>,
    values: Partial<InputOf<any>>
  ): Promise<InstanceRow<any>> {
    const lookup = match as Record<string, unknown>;
    return transaction(async () => {
      const found = await this.clone().whereRecord(lookup).first();
      // Values win over the match: the match identifies the row, it is not a
      // requested update.
      if (found !== null) return found.update(values as never);
      return createOrRace(this, lookup, {
        ...match,
        ...values,
      } as InputOf<any>);
    });
  },

  async create(
    this: QueryBuilder<any>,
    input: InputOf<any>
  ): Promise<InstanceRow<any>> {
    const bound = modelOf(this);
    const state = stateOf(this);
    const instance = createInstance(
      bound,
      filterInput(bound, input as Record<string, unknown>),
      false
    );
    const tenantField = tenantFieldOf(bound.ir);
    if (state.tenantId !== undefined && tenantField !== undefined) {
      (instance as Record<string, unknown>)[tenantField] = state.tenantId;
    }
    await (instance as unknown as { save(): Promise<unknown> }).save();
    return instance as unknown as InstanceRow<any>;
  },

  async insert(
    this: QueryBuilder<any>,
    rows: Array<Partial<InputOf<any>>>
  ): Promise<void> {
    if (rows.length === 0) return;
    const bound = modelOf(this);
    const binding = resolveBinding(bound);
    const state = stateOf(this);
    const identity = bound.name ?? bound.table ?? "Model";
    const meta = {
      audited: bound.audited,
      primaryKey: bound.ir.options.primaryKey ?? "id",
    };
    await transaction(() =>
      executeMapped(async () => {
        const tenantField = tenantFieldOf(bound.ir);
        const prepared: Array<Record<string, unknown>> = [];
        for (const row of rows) {
          const data = prepareWrite(
            bound,
            filterInput(bound, row as Record<string, unknown>)
          );
          stampDefaults(bound, data);
          if (bound.ir.options.timestamps) {
            const now = new Date();
            if (data["createdAt"] === undefined) data["createdAt"] = now;
            data["updatedAt"] = now;
          }
          if (state.tenantId !== undefined && tenantField !== undefined) {
            data[tenantField] = state.tenantId;
          }
          await fireHooks(bound.hooks, "beforeSave", {}, data, identity, meta);
          await fireHooks(
            bound.hooks,
            "beforeCreate",
            {},
            data,
            identity,
            meta
          );
          prepared.push(data);
        }
        const values = prepared.map((data) => {
          const out: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(data)) {
            const column = binding.columns.get(key);
            if (column !== undefined)
              out[column] = toDriver(value, binding.kinds.get(column));
          }
          return out;
        });
        // Bound the parameter count (Postgres caps at 65535 per statement):
        // batch by columns, with a sane row cap.
        const columnCount = Math.max(1, Object.keys(values[0] ?? {}).length);
        const batchSize = Math.max(
          1,
          Math.min(1000, Math.floor(60_000 / columnCount))
        );
        for (let start = 0; start < values.length; start += batchSize) {
          const batch = values.slice(start, start + batchSize);
          const inserted = (await getDb()
            .insertInto(binding.table)
            .values(batch)
            .returningAll()
            .execute()) as Array<Record<string, unknown>>;
          for (const row of inserted) {
            const hydrated = hydrateRow(binding, binding.kinds, row);
            applyReadCasts(bound.casts, hydrated);
            await fireHooks(
              bound.hooks,
              "afterCreate",
              {},
              hydrated,
              identity,
              meta
            );
            await fireHooks(
              bound.hooks,
              "afterSave",
              {},
              hydrated,
              identity,
              meta
            );
          }
        }
      })
    );
  },

  async destroy(this: QueryBuilder<any>, id: string): Promise<boolean> {
    const row = await this.find(id);
    if (row === null) return false;
    return (row as unknown as { delete(): Promise<boolean> }).delete();
  },

  async exists(this: QueryBuilder<any>): Promise<boolean> {
    const bound = modelOf(this);
    const binding = resolveBinding(bound);
    const row = await executeMapped(async () =>
      compileSelect(getDb(), binding, {
        ...scopedState(binding, stateOf(this)),
        limitValue: 1,
        offsetValue: undefined,
      }).executeTakeFirst()
    );
    return row !== undefined;
  },
};
