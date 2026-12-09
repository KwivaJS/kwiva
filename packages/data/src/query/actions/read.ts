// Read/terminal actions — fetch, find, first, create-by-record, insert, destroy.

import { NotFoundError } from "@kwiva/core";

import { getDb } from "../../runtime";
import type { InputOf, RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import {
  createInstance,
  filterInput,
  prepareWrite,
  stampDefaults,
  type InstanceRow,
} from "../../model/instance";
import { primaryKeyField, tenantFieldOf } from "../../model/concerns/partition";
import { loadWith } from "../../relations/planner";
import { QueryBuilder } from "../builder";
import { executeMapped, resolveBinding, runSelect } from "../compiler";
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

export interface ReadMethods<F extends FieldsRecord, R = RowOf<F>> {
  all(): Promise<Array<InstanceRow<F, R>>>;
  get(): Promise<Array<InstanceRow<F, R>>>;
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
  create(input: Partial<InputOf<F>>): Promise<InstanceRow<F, R>>;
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

  async first(this: QueryBuilder<any>): Promise<InstanceRow<any> | null> {
    const rows = await this.limit(1).get();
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
      return await this.where(pk as never, id as never).first();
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
    return this.whereIn(pk as never, ids as never).get();
  },

  async firstOrCreate(
    this: QueryBuilder<any>,
    match: Partial<InputOf<any>>,
    extra: Partial<InputOf<any>> = {}
  ): Promise<InstanceRow<any>> {
    const found = await this.whereRecord(
      match as Record<string, unknown>
    ).first();
    if (found !== null) return found;
    return this.create({ ...match, ...extra } as Partial<InputOf<any>>);
  },

  async firstOrNew(
    this: QueryBuilder<any>,
    match: Partial<InputOf<any>>,
    extra: Partial<InputOf<any>> = {}
  ): Promise<InstanceRow<any>> {
    const found = await this.whereRecord(
      match as Record<string, unknown>
    ).first();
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
    const found = await this.whereRecord(
      match as Record<string, unknown>
    ).first();
    // Values win over the match: the match identifies the row, it is not a
    // requested update.
    if (found !== null) return found.update(values as never);
    return this.create({ ...match, ...values } as Partial<InputOf<any>>);
  },

  async create(
    this: QueryBuilder<any>,
    input: Partial<InputOf<any>>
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
    await executeMapped(async () => {
      const values = rows.map((row) => {
        const filtered = prepareWrite(
          bound,
          filterInput(bound, row as Record<string, unknown>)
        );
        stampDefaults(bound, filtered);
        if (bound.ir.options.timestamps) {
          const now = new Date();
          if (filtered["createdAt"] === undefined) filtered["createdAt"] = now;
          filtered["updatedAt"] = now;
        }
        const tenantField = tenantFieldOf(bound.ir);
        if (state.tenantId !== undefined && tenantField !== undefined) {
          filtered[tenantField] = state.tenantId;
        }
        const out: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(filtered)) {
          const column = binding.columns.get(key);
          if (column !== undefined) out[column] = toDriver(value);
        }
        return out;
      });
      await getDb().insertInto(binding.table).values(values).execute();
    });
  },

  async destroy(this: QueryBuilder<any>, id: string): Promise<boolean> {
    const row = await this.find(id);
    if (row === null) return false;
    return (row as unknown as { delete(): Promise<boolean> }).delete();
  },

  async exists(this: QueryBuilder<any>): Promise<boolean> {
    const rows = await this.limit(1).get();
    return rows.length > 0;
  },
};
