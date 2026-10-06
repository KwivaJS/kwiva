// Fluent typed query builder — the Eloquent-style surface on every model
// (10-database.md#query-builder). Field refs are callbacks (`f => f.title`,
// typed by the row) or raw column strings (snake_case, passed through).
// Callbacks extract via proxy; strings are always raw columns.

import { NotFoundError } from "@kwiva/core";

import { getDb } from "../dialect/db";
import { sql } from "../dialect/kysely";
import type { BoundModel } from "../model/define-model";
import { fireHooks } from "../model/hooks";
import type { FieldsRecord } from "../model/fields";
import type { InputOf, RelationNames, RowOf } from "../model/define-model";
import {
  compileSelect,
  compileWriteBase,
  emptyState,
  executeMapped,
  resolveBinding,
  runSelect,
  type Operator,
  type QueryState,
  type SubSelect,
  type WhereNode,
} from "./compiler";
import {
  createInstance,
  filterInput,
  stampDefaults,
  type InstanceRow,
} from "./instance";
import { loadWith } from "../relations/planner";

// ---------------------------------------------------------------------------
// Field-ref types
// ---------------------------------------------------------------------------

/** Field-name map for callbacks: `f => f.title` extracts `"title"`. */
export type FieldNameMap<R> = { [K in keyof R]: K };

/** A field reference: typed callback, row key, or raw column string. */
export type FieldRefArg<
  F extends FieldsRecord,
  K extends keyof RowOf<F> = keyof RowOf<F>,
> = ((fields: FieldNameMap<RowOf<F>>) => K) | K | (string & {});

/** A relation reference for `.with()`: typed callback or relation name. */
export type RelRefArg<F extends FieldsRecord> =
  | ((rels: RelationNames<F>) => string)
  | (keyof RelationNames<F> & string)
  | (string & {});

function fieldKey<F extends FieldsRecord>(
  bound: BoundModel,
  ref: FieldRefArg<F>
): { key: string; raw: boolean } {
  void bound;
  if (typeof ref === "function") {
    const key = tryFieldKey(
      ref as unknown as (f: Record<string, string>) => unknown
    );
    if (key === undefined) throw new Error("invalid field reference");
    return { key, raw: false };
  }
  return { key: ref as string, raw: true };
}

/**
 * Probe a function with the field-name proxy: field callbacks (`f => f.title`)
 * return a string key; group callbacks (`q => {...}`) throw when their body
 * calls builder methods on the proxy. Distinguishes the two `where()` forms.
 */
function tryFieldKey(
  fn: (f: Record<string, string>) => unknown
): string | undefined {
  try {
    const proxy = new Proxy({}, { get: (_, p) => p as string }) as Record<
      string,
      string
    >;
    const out = fn(proxy);
    return typeof out === "string" ? out : undefined;
  } catch {
    return undefined;
  }
}

function relName<F extends FieldsRecord>(ref: RelRefArg<F>): string {
  if (typeof ref === "function") {
    const proxy = new Proxy({}, { get: (_, p) => p as string }) as Record<
      string,
      string
    >;
    return (ref as (f: Record<string, string>) => string)(proxy);
  }
  return ref as string;
}

// ---------------------------------------------------------------------------
// SubQuery (documented `where(f, op, q => ...)` shape)
// ---------------------------------------------------------------------------

export class SubQuery {
  private selects: Array<{ field: string; raw: boolean }> = [];
  private table = "";
  private wheres: WhereNode[] = [];
  private orderBys: Array<{
    field: string;
    dir: "asc" | "desc";
    raw: boolean;
  }> = [];
  private limitValue?: number;

  select(...refs: Array<(f: Record<string, string>) => string>): this {
    const proxy = new Proxy({}, { get: (_, p) => p as string }) as Record<
      string,
      string
    >;
    for (const ref of refs) this.selects.push({ field: ref(proxy), raw: true });
    return this;
  }

  from(table: string): this {
    this.table = table;
    return this;
  }

  where(field: string, value: unknown): this;
  where(field: string, op: string, value: unknown): this;
  where(field: string, opOrValue: unknown, value?: unknown): this {
    if (value === undefined)
      this.wheres.push({
        kind: "basic",
        field,
        op: "=",
        value: opOrValue,
        raw: true,
      });
    else
      this.wheres.push({
        kind: "basic",
        field,
        op: opOrValue as string,
        value,
        raw: true,
      });
    return this;
  }

  orderBy(field: string, dir: "asc" | "desc" = "asc"): this {
    this.orderBys.push({ field, dir, raw: true });
    return this;
  }

  limit(n: number): this {
    this.limitValue = n;
    return this;
  }

  toSubSelect(): SubSelect {
    return {
      table: this.table,
      selects: this.selects,
      wheres: this.wheres,
      orderBys: this.orderBys,
      limitValue: this.limitValue,
    };
  }
}

// ---------------------------------------------------------------------------
// QueryBuilder
// ---------------------------------------------------------------------------

/** A builder with sibling scope methods attached (scope-first chaining). */
export type ScopedBuilder<F extends FieldsRecord, S> = QueryBuilder<
  F,
  RowOf<F>
> & {
  [K in keyof S]: (...args: any[]) => ScopedBuilder<F, S>;
};

export class QueryBuilder<F extends FieldsRecord, R = RowOf<F>> {
  protected state: QueryState = emptyState();

  constructor(protected bound: BoundModel) {}

  /** Internal: set the tenant scope (services pass `ctx.tenant.id`). */
  tenant(id: string): this {
    this.state.tenantId = id;
    return this;
  }

  /** Internal: apply a named scope. */
  scope(name: string, ...args: any[]): this {
    const fn = this.bound.scopes[name];
    if (fn === undefined) throw new Error(`unknown scope "${name}"`);
    const out = (fn as (...a: unknown[]) => unknown)(this, ...args);
    return (out ?? this) as this;
  }

  /** Internal: attach sibling scope methods for scope-first chaining. */
  withScopes(scopes: Record<string, (...args: any[]) => unknown>): this {
    const out = this as unknown as Record<
      string,
      (...args: unknown[]) => unknown
    >;
    for (const [name, fn] of Object.entries(scopes)) {
      out[name] = (...args: unknown[]) => {
        (fn as (...a: unknown[]) => unknown)(out, ...args);
        return out;
      };
    }
    return this;
  }

  where<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    value: RowOf<F>[K] | null
  ): this;
  where<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    op: Operator | string,
    value: unknown
  ): this;
  where<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    op: Operator | string,
    sub: (q: SubQuery) => void
  ): this;
  where(clauses: unknown[]): this;
  where(group: (q: QueryBuilder<F, R>) => void): this;
  where(
    ref: FieldRefArg<F> | unknown[] | ((q: QueryBuilder<F, R>) => void),
    opOrValue?: unknown,
    value?: unknown
  ): this {
    if (Array.isArray(ref)) {
      this.state.wheres.push(...parseFlatArray(ref));
      return this;
    }
    if (
      typeof ref === "function" &&
      tryFieldKey(ref as unknown as (f: Record<string, string>) => unknown) ===
        undefined
    ) {
      const sub = new QueryBuilder<F, R>(this.bound);
      (ref as (q: QueryBuilder<F, R>) => void)(sub);
      this.state.wheres.push({
        kind: "group",
        connector: "and",
        nodes: sub.state.wheres,
      });
      return this;
    }
    const { key, raw } = fieldKey(this.bound, ref as FieldRefArg<F>);
    if (typeof opOrValue === "function") {
      const sub = new SubQuery();
      (opOrValue as (q: SubQuery) => void)(sub);
      this.state.wheres.push({
        kind: "subquery",
        field: key,
        op: value as string,
        sub: sub.toSubSelect(),
        raw,
      });
      return this;
    }
    if (value === undefined) {
      this.state.wheres.push({
        kind: "basic",
        field: key,
        op: "=",
        value: opOrValue,
        raw,
      });
    } else {
      this.state.wheres.push({
        kind: "basic",
        field: key,
        op: opOrValue as string,
        value,
        raw,
      });
    }
    return this;
  }

  /** Equality where from a record (`{ title: "x" }`) — used by upsert/seeders. */
  whereRecord(record: Record<string, unknown>): this {
    for (const [key, value] of Object.entries(record)) {
      this.state.wheres.push({
        kind: "basic",
        field: key,
        op: "=",
        value,
        raw: false,
      });
    }
    return this;
  }

  orWhere<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    value: RowOf<F>[K] | null
  ): this;
  orWhere<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    op: Operator | string,
    value: unknown
  ): this;
  orWhere(ref: FieldRefArg<F>, opOrValue: unknown, value?: unknown): this {
    const { key, raw } = fieldKey(this.bound, ref);
    const node: WhereNode =
      value === undefined
        ? { kind: "basic", field: key, op: "=", value: opOrValue, raw }
        : { kind: "basic", field: key, op: opOrValue as string, value, raw };
    this.state.wheres.push({ kind: "bool", connector: "or", node });
    return this;
  }

  whereIn<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    values: Array<RowOf<F>[K]>
  ): this {
    const { key, raw } = fieldKey(this.bound, ref);
    this.state.wheres.push({
      kind: "in",
      field: key,
      values,
      negate: false,
      raw,
    });
    return this;
  }

  whereNotIn<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    values: Array<RowOf<F>[K]>
  ): this {
    const { key, raw } = fieldKey(this.bound, ref);
    this.state.wheres.push({
      kind: "in",
      field: key,
      values,
      negate: true,
      raw,
    });
    return this;
  }

  whereNull<K extends keyof RowOf<F>>(ref: FieldRefArg<F, K>): this {
    const { key, raw } = fieldKey(this.bound, ref);
    this.state.wheres.push({ kind: "null", field: key, negate: false, raw });
    return this;
  }

  whereNotNull<K extends keyof RowOf<F>>(ref: FieldRefArg<F, K>): this {
    const { key, raw } = fieldKey(this.bound, ref);
    this.state.wheres.push({ kind: "null", field: key, negate: true, raw });
    return this;
  }

  whereBetween<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    range: [RowOf<F>[K], RowOf<F>[K]]
  ): this {
    const { key, raw } = fieldKey(this.bound, ref);
    this.state.wheres.push({
      kind: "between",
      field: key,
      from: range[0],
      to: range[1],
      raw,
    });
    return this;
  }

  whereLike<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    pattern: string
  ): this {
    const { key, raw } = fieldKey(this.bound, ref);
    this.state.wheres.push({
      kind: "basic",
      field: key,
      op: "ilike",
      value: pattern,
      raw,
    });
    return this;
  }

  orderBy<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    dir: "asc" | "desc" = "asc"
  ): this {
    const { key, raw } = fieldKey(this.bound, ref);
    this.state.orderBys.push({ field: key, dir, raw });
    return this;
  }

  limit(n: number): this {
    this.state.limitValue = n;
    return this;
  }

  offset(n: number): this {
    this.state.offsetValue = n;
    return this;
  }

  select<K extends keyof RowOf<F>>(
    ...refs: Array<FieldRefArg<F, K>>
  ): QueryBuilder<F, Pick<RowOf<F>, K>> {
    const out = new QueryBuilder<F, Pick<RowOf<F>, K>>(this.bound);
    out.state = {
      ...this.state,
      selects: refs.map((r) => {
        const { key, raw } = fieldKey(this.bound, r);
        return { field: key, raw };
      }),
    };
    return out;
  }

  distinct(): this {
    this.state.distinctFlag = true;
    return this;
  }

  with(...refs: Array<RelRefArg<F>>): this {
    for (const ref of refs) this.state.withs.push(relName(ref));
    return this;
  }

  withTrashed(): this {
    this.state.withTrashedFlag = true;
    return this;
  }

  onlyTrashed(): this {
    this.state.onlyTrashedFlag = true;
    return this;
  }

  join(table: string, left: FieldRefArg<F>, right: string): this {
    return this.joinOn(table, "inner", left, right);
  }

  leftJoin(table: string, left: FieldRefArg<F>, right: string): this {
    return this.joinOn(table, "left", left, right);
  }

  private joinOn(
    table: string,
    kind: "inner" | "left",
    left: FieldRefArg<F>,
    right: string
  ): this {
    const { key, raw } = fieldKey(this.bound, left);
    this.state.joins.push({ table, kind, left: key, leftRaw: raw, right });
    return this;
  }

  // -- terminals --

  async all(): Promise<Array<InstanceRow<F, R>>> {
    return this.get();
  }

  async get(): Promise<Array<InstanceRow<F, R>>> {
    const binding = resolveBinding(this.bound);
    const rows = await runSelect(getDb(), binding, this.state);
    const instances = rows.map((row) =>
      createInstance(this.bound, row, true)
    ) as Array<InstanceRow<F, R>>;
    if (this.state.withs.length > 0) {
      await loadWith(
        this.bound,
        instances as Array<Record<string, unknown>>,
        this.state.withs,
        this.state.tenantId,
        (target, data) => createInstance(target, data, true)
      );
    }
    return instances;
  }

  async first(): Promise<InstanceRow<F, R> | null> {
    const rows = await this.limit(1).get();
    return rows[0] ?? null;
  }

  async firstOrFail(): Promise<InstanceRow<F, R>> {
    const row = await this.first();
    if (row === null) throw new NotFoundError("No record found");
    return row;
  }

  async find(id: string): Promise<InstanceRow<F, R> | null> {
    const pk = this.bound.ir.options.primaryKey ?? "id";
    try {
      return await this.where(
        pk as keyof RowOf<F> & string,
        id as never
      ).first();
    } catch (error) {
      // Malformed PK literals (e.g. non-uuid `id`) are indistinguishable
      // from missing rows — return null instead of a driver syntax error.
      if (errorCodeOf(error) === "22P02") return null;
      throw error;
    }
  }

  async findOrFail(id: string): Promise<InstanceRow<F, R>> {
    const row = await this.find(id);
    if (row === null) throw new NotFoundError("No record found");
    return row;
  }

  async findMany(ids: string[]): Promise<Array<InstanceRow<F, R>>> {
    const pk = this.bound.ir.options.primaryKey ?? "id";
    return this.whereIn(pk as keyof RowOf<F> & string, ids as never).get();
  }

  async firstOrCreate(
    match: Partial<InputOf<F>>,
    extra: Partial<InputOf<F>> = {}
  ): Promise<InstanceRow<F, R>> {
    const found = await this.whereRecord(
      match as Record<string, unknown>
    ).first();
    if (found !== null) return found;
    return this.create({ ...match, ...extra } as Partial<InputOf<F>>);
  }

  async updateOrCreate(
    match: Partial<InputOf<F>>,
    values: Partial<InputOf<F>>
  ): Promise<InstanceRow<F, R>> {
    const found = await this.whereRecord(
      match as Record<string, unknown>
    ).first();
    if (found !== null)
      return found.update({ ...values, ...match } as Partial<R>);
    return this.create({ ...match, ...values } as Partial<InputOf<F>>);
  }

  async create(input: Partial<InputOf<F>>): Promise<InstanceRow<F, R>> {
    const instance = createInstance(
      this.bound,
      filterInput(this.bound, input as Record<string, unknown>),
      false
    );
    if (
      this.state.tenantId !== undefined &&
      this.bound.tenantField !== undefined
    ) {
      (instance as Record<string, unknown>)[this.bound.tenantField] =
        this.state.tenantId;
    }
    await (instance as unknown as { save(): Promise<unknown> }).save();
    return instance as unknown as InstanceRow<F, R>;
  }

  async insert(rows: Array<Partial<InputOf<F>>>): Promise<void> {
    if (rows.length === 0) return;
    const binding = resolveBinding(this.bound);
    await executeMapped(async () => {
      const values = rows.map((row) => {
        const filtered = filterInput(
          this.bound,
          row as Record<string, unknown>
        );
        stampDefaults(this.bound, filtered);
        if (this.bound.ir.options.timestamps) {
          const now = new Date();
          if (filtered["createdAt"] === undefined) filtered["createdAt"] = now;
          filtered["updatedAt"] = now;
        }
        if (
          this.state.tenantId !== undefined &&
          this.bound.tenantField !== undefined
        ) {
          filtered[this.bound.tenantField] = this.state.tenantId;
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
  }

  async destroy(id: string): Promise<boolean> {
    const row = await this.find(id);
    if (row === null) return false;
    return (row as unknown as { delete(): Promise<boolean> }).delete();
  }

  async count(): Promise<number> {
    const binding = resolveBinding(this.bound);
    return executeMapped(async () => {
      const row = (await compileSelect(getDb(), binding, {
        ...this.state,
        selects: [],
        orderBys: [],
        limitValue: undefined,
        offsetValue: undefined,
      })
        .select(
          (eb: {
            fn: Record<string, () => { as: (n: string) => unknown }>;
          }) => {
            const apply = eb.fn["countAll"];
            if (apply === undefined)
              throw new Error('unknown aggregate "countAll"');
            return apply().as("n");
          }
        )
        .executeTakeFirstOrThrow()) as unknown as {
        n: string | number | bigint;
      };
      return Number(row.n);
    });
  }

  async exists(): Promise<boolean> {
    const rows = await this.limit(1).get();
    return rows.length > 0;
  }

  private async aggregate(
    fn: "max" | "min" | "sum" | "avg",
    field: string
  ): Promise<number | null> {
    const binding = resolveBinding(this.bound);
    const column = binding.columns.get(field) ?? field;
    return executeMapped(async () => {
      const row = (await compileSelect(getDb(), binding, {
        ...this.state,
        selects: [],
        orderBys: [],
        limitValue: undefined,
        offsetValue: undefined,
      })
        .select(
          (eb: {
            fn: Record<string, (c: string) => { as: (n: string) => unknown }>;
          }) => {
            const apply = eb.fn[fn];
            if (apply === undefined)
              throw new Error(`unknown aggregate "${fn}"`);
            return apply(column).as("v");
          }
        )
        .executeTakeFirst()) as unknown as
        { v: string | number | bigint | null } | undefined;
      if (row === undefined || row.v === null) return null;
      return Number(row.v);
    });
  }

  async max<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>
  ): Promise<number | null> {
    return this.aggregate("max", fieldKey(this.bound, ref).key);
  }

  async sum<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>
  ): Promise<number | null> {
    return this.aggregate("sum", fieldKey(this.bound, ref).key);
  }

  async avg<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>
  ): Promise<number | null> {
    return this.aggregate("avg", fieldKey(this.bound, ref).key);
  }

  async pluck<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>
  ): Promise<Array<RowOf<F>[K]>>;
  async pluck(ref: string): Promise<unknown[]>;
  async pluck(ref: FieldRefArg<F>): Promise<unknown[]> {
    const { key, raw } = fieldKey(this.bound, ref);
    const binding = resolveBinding(this.bound);
    const column = raw ? key : (binding.columns.get(key) ?? key);
    return executeMapped(async () => {
      const rows = (await compileSelect(getDb(), binding, {
        ...this.state,
        selects: [{ field: column, raw: true }],
        orderBys: [],
        limitValue: undefined,
        offsetValue: undefined,
      }).execute()) as Array<Record<string, unknown>>;
      return rows.map((row) => row[column]);
    });
  }

  async value<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>
  ): Promise<RowOf<F>[K] | null> {
    const rows = await this.limit(1).pluck(ref);
    return (rows[0] as RowOf<F>[K] | undefined) ?? null;
  }

  async chunk(
    size: number,
    fn: (rows: Array<InstanceRow<F, R>>) => void | Promise<void>
  ): Promise<void> {
    let offset = 0;
    for (;;) {
      const page = await this.clone().offset(offset).limit(size).get();
      if (page.length === 0) return;
      await fn(page);
      if (page.length < size) return;
      offset += size;
    }
  }

  async *lazy(size = 100): AsyncGenerator<InstanceRow<F, R>> {
    let offset = 0;
    for (;;) {
      const page = await this.clone().offset(offset).limit(size).get();
      if (page.length === 0) return;
      for (const row of page) yield row;
      if (page.length < size) return;
      offset += size;
    }
  }

  async *cursor(): AsyncGenerator<InstanceRow<F, R>> {
    const pk = this.bound.ir.options.primaryKey ?? "id";
    let last: unknown = undefined;
    for (;;) {
      const page = this.clone();
      if (last !== undefined)
        page.where(pk as keyof RowOf<F> & string, ">", last as never);
      const batch = await page
        .orderBy(pk as keyof RowOf<F> & string, "asc")
        .limit(100)
        .get();
      if (batch.length === 0) return;
      for (const row of batch) {
        yield row;
        last = (row as unknown as Record<string, unknown>)[pk];
      }
      if (batch.length < 100) return;
    }
  }

  async update(values: Partial<InputOf<F>>): Promise<number> {
    const binding = resolveBinding(this.bound);
    return executeMapped(async () => {
      const filtered = filterInput(
        this.bound,
        values as Record<string, unknown>
      );
      if (this.bound.ir.options.timestamps) filtered["updatedAt"] = new Date();
      const set: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(filtered)) {
        const column = binding.columns.get(key);
        if (column !== undefined) set[column] = toDriver(value);
      }
      if (Object.keys(set).length === 0) return 0;
      // Count via RETURNING (driver affected-row counts are unreliable).
      const rows = (await compileWriteBase(
        getDb(),
        binding,
        this.state,
        "update"
      )
        .set(set)
        .returning(binding.pkColumn)
        .execute()) as unknown[];
      return rows.length;
    });
  }

  async delete(): Promise<number> {
    const binding = resolveBinding(this.bound);
    return executeMapped(async () => {
      if (
        binding.softDeleteColumn !== undefined &&
        this.state.onlyTrashedFlag !== true
      ) {
        const rows = (await compileWriteBase(
          getDb(),
          binding,
          this.state,
          "update"
        )
          .set({ [binding.softDeleteColumn]: new Date() })
          .returning(binding.pkColumn)
          .execute()) as unknown[];
        return rows.length;
      }
      const rows = (await compileWriteBase(
        getDb(),
        binding,
        this.state,
        "delete"
      )
        .returning(binding.pkColumn)
        .execute()) as unknown[];
      return rows.length;
    });
  }

  async forceDelete(): Promise<number> {
    const binding = resolveBinding(this.bound);
    return executeMapped(async () => {
      // Bypass the soft-delete scope: force-deleting trashed rows must work.
      const state = { ...this.state, withTrashedFlag: true };
      const rows = (await compileWriteBase(getDb(), binding, state, "delete")
        .returning(binding.pkColumn)
        .execute()) as unknown[];
      return rows.length;
    });
  }

  async restore(): Promise<number> {
    const binding = resolveBinding(this.bound);
    if (binding.softDeleteColumn === undefined) return 0;
    return executeMapped(async () => {
      // Bypass the soft-delete scope: trashed rows are the target.
      const state = { ...this.state, withTrashedFlag: true };
      const rows = (await compileWriteBase(getDb(), binding, state, "update")
        .set({ [binding.softDeleteColumn as string]: null })
        .returning(binding.pkColumn)
        .execute()) as unknown[];
      return rows.length;
    });
  }

  async increment<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    amount = 1
  ): Promise<number> {
    return this.adjust(ref, amount);
  }

  async decrement<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    amount = 1
  ): Promise<number> {
    return this.adjust(ref, -amount);
  }

  private async adjust<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    amount: number
  ): Promise<number> {
    const binding = resolveBinding(this.bound);
    const { key, raw } = fieldKey(this.bound, ref);
    const column = raw ? key : (binding.columns.get(key) ?? key);
    return executeMapped(async () => {
      const rows = (await compileWriteBase(
        getDb(),
        binding,
        this.state,
        "update"
      )
        .set({ [column]: sql`${sql.ref(column)} + ${amount}` })
        .returning(binding.pkColumn)
        .execute()) as unknown[];
      return rows.length;
    });
  }

  private clone(): QueryBuilder<F, R> {
    const out = new QueryBuilder<F, R>(this.bound);
    out.state = {
      wheres: [...this.state.wheres],
      orderBys: [...this.state.orderBys],
      withs: [...this.state.withs],
      joins: [...(this.state.joins ?? [])],
      ...(this.state.limitValue !== undefined
        ? { limitValue: this.state.limitValue }
        : {}),
      ...(this.state.offsetValue !== undefined
        ? { offsetValue: this.state.offsetValue }
        : {}),
      ...(this.state.selects !== undefined
        ? { selects: [...this.state.selects] }
        : {}),
      ...(this.state.distinctFlag !== undefined
        ? { distinctFlag: this.state.distinctFlag }
        : {}),
      ...(this.state.withTrashedFlag !== undefined
        ? { withTrashedFlag: this.state.withTrashedFlag }
        : {}),
      ...(this.state.onlyTrashedFlag !== undefined
        ? { onlyTrashedFlag: this.state.onlyTrashedFlag }
        : {}),
      ...(this.state.tenantId !== undefined
        ? { tenantId: this.state.tenantId }
        : {}),
    };
    return out;
  }
}

function parseFlatArray(clauses: unknown[]): WhereNode[] {
  const OPERATORS = new Set([
    "=",
    ">",
    "<",
    ">=",
    "<=",
    "<>",
    "!=",
    "like",
    "ilike",
  ]);
  const nodes: WhereNode[] = [];
  let i = 0;
  while (i < clauses.length) {
    const ref = clauses[i];
    if (typeof ref === "function") {
      const key = tryFieldKey(ref as (f: Record<string, string>) => unknown);
      if (key === undefined) {
        i += 1;
        continue;
      }
      const next = clauses[i + 1];
      if (typeof next === "string" && OPERATORS.has(next)) {
        nodes.push({
          kind: "basic",
          field: key,
          op: next,
          value: clauses[i + 2],
          raw: false,
        });
        i += 3;
      } else {
        nodes.push({
          kind: "basic",
          field: key,
          op: "=",
          value: next,
          raw: false,
        });
        i += 2;
      }
    } else {
      i += 1;
    }
  }
  return nodes;
}

function toDriver(value: unknown): unknown {
  if (value instanceof Date) return value;
  if (typeof value === "bigint") return value;
  if (typeof value === "object" && value !== null) return JSON.stringify(value);
  return value;
}

/** Postgres error code through Kwiva/caused chains (`22P02` = bad literal). */
function errorCodeOf(error: unknown): string | undefined {
  let current: unknown = error;
  for (
    let i = 0;
    i < 5 && typeof current === "object" && current !== null;
    i++
  ) {
    const record = current as { code?: unknown; cause?: unknown };
    // Postgres codes are 5 alphanumerics; Kwiva codes (`NOT_FOUND`, …) are not.
    if (typeof record.code === "string" && /^[0-9A-Z]{5}$/.test(record.code))
      return record.code;
    current = record.cause;
  }
  return undefined;
}
