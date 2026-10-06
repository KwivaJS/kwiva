// Hydrated instances — rows with an Eloquent-style API: `save/update/delete`,
// dirty checking (`isDirty/isClean/wasChanged/getOriginal`), `toJSON` with
// hidden/visible/appends, and relation handles (`post.author.load()`).
//
// Instances are plain objects (data as own props) with methods on the
// prototype and internals as non-enumerables. Persistence funnels through
// the compiler (no builder import — avoids a runtime cycle).

import type { BoundModel } from "../model/define-model";
import type { FieldsRecord, RelationNames, RowOf } from "../model/define-model";
import { fireHooks } from "../model/hooks";
import { getDb } from "../dialect/db";
import { compileWriteBase, executeMapped, resolveBinding } from "./compiler";
import { hydrateRow } from "./hydrate";
import { loadRelationData } from "../relations/loader";

export interface InstanceApi {
  save(): Promise<this>;
  update(data: Record<string, unknown>): Promise<this>;
  delete(): Promise<boolean>;
  forceDelete(): Promise<boolean>;
  restore(): Promise<this>;
  readonly trashed: boolean;
  isDirty(field?: string | ((f: Record<string, string>) => string)): boolean;
  isClean(field?: string | ((f: Record<string, string>) => string)): boolean;
  wasChanged(field?: string | ((f: Record<string, string>) => string)): boolean;
  getOriginal(
    field?: string | ((f: Record<string, string>) => string)
  ): unknown;
  toJSON(): Record<string, unknown>;
}

/**
 * Typed hydrated instance: row fields plus the persistence API and
 * relation handles (`post.author.load()`).
 */
export type InstanceRow<F extends FieldsRecord, R = RowOf<F>> = R & {
  save(): Promise<InstanceRow<F, R>>;
  update(data: Partial<R>): Promise<InstanceRow<F, R>>;
  delete(): Promise<boolean>;
  forceDelete(): Promise<boolean>;
  restore(): Promise<InstanceRow<F, R>>;
  readonly trashed: boolean;
  isDirty(
    field?: keyof R | ((fields: Record<keyof R, keyof R>) => keyof R)
  ): boolean;
  isClean(
    field?: keyof R | ((fields: Record<keyof R, keyof R>) => keyof R)
  ): boolean;
  wasChanged(
    field?: keyof R | ((fields: Record<keyof R, keyof R>) => keyof R)
  ): boolean;
  getOriginal(
    field?: keyof R | ((fields: Record<keyof R, keyof R>) => keyof R)
  ): unknown;
  toJSON(): Record<string, unknown>;
} & {
  [K in keyof RelationNames<F>]: { load(): Promise<unknown> };
};

/** Runtime `this` for instance methods: data index + API surface. */
type AnyInstance = Record<string, unknown> & InstanceApi;

interface Internals {
  bound: BoundModel;
  exists: boolean;
  original: Record<string, unknown>;
  preSave: Record<string, unknown> | undefined;
}

const INTERNALS = new WeakMap<object, Internals>();

function internalsOf(instance: object): Internals {
  const internals = INTERNALS.get(instance);
  if (internals === undefined) throw new Error("not a model instance");
  return internals;
}

function dataKeys(bound: BoundModel): string[] {
  return [...Object.keys(bound.ir.fields), ...belongsToFKs(bound)];
}

function belongsToFKs(bound: BoundModel): string[] {
  return Object.values(bound.ir.relations)
    .filter((r) => r.type === "belongsTo")
    .map((r) => `${r.name}Id`);
}

/** Mass-assignment filter (Eloquent `$fillable`/`$guarded`; guarded wins). */
export function filterInput(
  bound: BoundModel,
  data: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (bound.guarded.includes(key)) continue;
    if (bound.fillable !== undefined && !bound.fillable.includes(key)) continue;
    out[key] = value;
  }
  return out;
}

/**
 * Stamp framework-managed defaults (D8): uuid PKs generate app-side via
 * `crypto.randomUUID()`; other `hasDefault` fields take their IR default.
 * Runs on every insert path (single + bulk) so behavior is identical with
 * or without DB-level defaults.
 */
export function stampDefaults(
  bound: BoundModel,
  data: Record<string, unknown>
): void {
  for (const field of Object.values(bound.ir.fields)) {
    if (field.primaryKey && (field.kind === "id" || field.kind === "uuid")) {
      if (data[field.name] === undefined || data[field.name] === null) {
        data[field.name] = crypto.randomUUID();
      }
    } else if (data[field.name] === undefined && field.hasDefault) {
      data[field.name] = field.default;
    }
  }
}

function snapshot(
  instance: object,
  bound: BoundModel
): Record<string, unknown> {
  const snap: Record<string, unknown> = {};
  for (const key of dataKeys(bound)) {
    if (key in instance) snap[key] = (instance as Record<string, unknown>)[key];
  }
  return snap;
}

function diffCount(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
  field?: string
): number {
  const keys =
    field !== undefined
      ? [field]
      : [...new Set([...Object.keys(a), ...Object.keys(b)])];
  let n = 0;
  for (const key of keys) {
    if (
      !Object.is(a[key], b[key]) &&
      JSON.stringify(a[key]) !== JSON.stringify(b[key])
    )
      n++;
  }
  return n;
}

class InstanceBase {
  async save(this: AnyInstance): Promise<this> {
    const { bound } = internalsOf(this);
    const binding = resolveBinding(bound);
    if (internalsOf(this).exists) {
      const original = internalsOf(this).original;
      const current = snapshot(this, bound);
      const dirty: Record<string, unknown> = {};
      for (const key of Object.keys(current)) {
        if (JSON.stringify(current[key]) !== JSON.stringify(original[key]))
          dirty[key] = current[key];
      }
      internalsOf(this).preSave = { ...original };
      if (Object.keys(dirty).length > 0) {
        const columns = binding.kinds;
        void columns;
        const payload = await executeMapped(async () => {
          await fireHooks(bound.hooks, "beforeSave", {}, dirty);
          await fireHooks(bound.hooks, "beforeUpdate", {}, dirty);
          const set: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(dirty)) {
            const column = binding.columns.get(key);
            if (column !== undefined) set[column] = toDriver(value);
          }
          if (bound.ir.options.timestamps && binding.columns.has("updatedAt")) {
            set[binding.columns.get("updatedAt") as string] = new Date();
          }
          if (Object.keys(set).length === 0) return;
          await compileWriteBase(
            getDb(),
            binding,
            {
              wheres: pkWhere(binding, this),
              orderBys: [],
              withs: [],
              joins: [],
            },
            "update"
          )
            .set(set)
            .execute();
          await fireHooks(bound.hooks, "afterUpdate", {}, dirty);
          await fireHooks(bound.hooks, "afterSave", {}, dirty);
        });
        void payload;
      } else {
        internalsOf(this).preSave = { ...original };
      }
      if (bound.ir.options.timestamps && "updatedAt" in this)
        this["updatedAt"] = new Date();
      internalsOf(this).original = snapshot(this, bound);
      return this as this;
    }
    // Insert path.
    const data = filterInput(bound, pickData(this, bound));
    stampDefaults(bound, data);
    if (bound.ir.options.timestamps) {
      const now = new Date();
      if (data["createdAt"] === undefined) data["createdAt"] = now;
      data["updatedAt"] = now;
    }
    const row = await executeMapped(async () => {
      await fireHooks(bound.hooks, "beforeSave", {}, data);
      await fireHooks(bound.hooks, "beforeCreate", {}, data);
      const columns = binding.kinds;
      const values: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(data)) {
        const column = binding.columns.get(key);
        if (column !== undefined) values[column] = toDriver(value);
      }
      const inserted = await getDb()
        .insertInto(binding.table)
        .values(values)
        .returningAll()
        .executeTakeFirstOrThrow();
      const hydrated = hydrateRow(
        binding,
        columns,
        inserted as Record<string, unknown>
      );
      await fireHooks(bound.hooks, "afterCreate", {}, hydrated);
      await fireHooks(bound.hooks, "afterSave", {}, hydrated);
      return hydrated;
    });
    Object.assign(this, row);
    internalsOf(this).exists = true;
    internalsOf(this).original = snapshot(this, bound);
    internalsOf(this).preSave = undefined;
    return this as this;
  }

  async update(
    this: AnyInstance,
    data: Record<string, unknown>
  ): Promise<this> {
    Object.assign(this, filterInput(internalsOf(this).bound, data));
    return this.save() as Promise<this>;
  }

  async delete(this: AnyInstance): Promise<boolean> {
    const { bound } = internalsOf(this);
    const binding = resolveBinding(bound);
    return executeMapped(async () => {
      await fireHooks(bound.hooks, "beforeDelete", {}, snapshot(this, bound));
      if (
        bound.ir.options.softDelete &&
        binding.softDeleteColumn !== undefined
      ) {
        const now = new Date();
        await compileWriteBase(
          getDb(),
          binding,
          {
            wheres: pkWhere(binding, this),
            orderBys: [],
            withs: [],
            joins: [],
          },
          "update"
        )
          .set({ [binding.softDeleteColumn]: now })
          .execute();
        this["deletedAt"] = now;
        internalsOf(this).original = snapshot(this, bound);
      } else {
        await compileWriteBase(
          getDb(),
          binding,
          {
            wheres: pkWhere(binding, this),
            orderBys: [],
            withs: [],
            joins: [],
          },
          "delete"
        ).execute();
        internalsOf(this).exists = false;
      }
      await fireHooks(bound.hooks, "afterDelete", {}, snapshot(this, bound));
      return true;
    });
  }

  async forceDelete(this: AnyInstance): Promise<boolean> {
    const { bound } = internalsOf(this);
    const binding = resolveBinding(bound);
    return executeMapped(async () => {
      await fireHooks(
        bound.hooks,
        "beforeForceDelete",
        {},
        snapshot(this, bound)
      );
      // Bypass the soft-delete scope: force-deleting a trashed row must work.
      await compileWriteBase(
        getDb(),
        binding,
        {
          wheres: pkWhere(binding, this),
          orderBys: [],
          withs: [],
          joins: [],
          withTrashedFlag: true,
        },
        "delete"
      ).execute();
      internalsOf(this).exists = false;
      await fireHooks(
        bound.hooks,
        "afterForceDelete",
        {},
        snapshot(this, bound)
      );
      return true;
    });
  }

  async restore(this: AnyInstance): Promise<this> {
    const { bound } = internalsOf(this);
    const binding = resolveBinding(bound);
    if (binding.softDeleteColumn === undefined) return this as this;
    await executeMapped(async () => {
      await fireHooks(bound.hooks, "beforeRestore", {}, snapshot(this, bound));
      // Bypass the soft-delete scope: the row is trashed by definition.
      await compileWriteBase(
        getDb(),
        binding,
        {
          wheres: pkWhere(binding, this),
          orderBys: [],
          withs: [],
          joins: [],
          withTrashedFlag: true,
        },
        "update"
      )
        .set({ [binding.softDeleteColumn as string]: null })
        .execute();
      await fireHooks(bound.hooks, "afterRestore", {}, snapshot(this, bound));
    });
    delete this["deletedAt"];
    internalsOf(this).original = snapshot(this, bound);
    return this as this;
  }

  get trashed(): boolean {
    return (this as Record<string, unknown>)["deletedAt"] != null;
  }

  isDirty(
    this: AnyInstance,
    field?: string | ((f: Record<string, string>) => string)
  ): boolean {
    const { bound, original } = internalsOf(this);
    return diffCount(original, snapshot(this, bound), resolveKey(field)) > 0;
  }

  isClean(
    this: AnyInstance,
    field?: string | ((f: Record<string, string>) => string)
  ): boolean {
    return !this.isDirty(field);
  }

  wasChanged(
    this: AnyInstance,
    field?: string | ((f: Record<string, string>) => string)
  ): boolean {
    const { bound, preSave } = internalsOf(this);
    if (preSave === undefined) return false;
    return diffCount(preSave, snapshot(this, bound), resolveKey(field)) > 0;
  }

  getOriginal(
    this: AnyInstance,
    field?: string | ((f: Record<string, string>) => string)
  ): unknown {
    const { original } = internalsOf(this);
    if (field === undefined) return { ...original };
    return original[resolveKey(field) as string];
  }

  toJSON(this: AnyInstance): Record<string, unknown> {
    const { bound } = internalsOf(this);
    const options = bound.ir.options;
    const out: Record<string, unknown> = {};
    const hidden = new Set(options.hidden ?? []);
    const visible = options.visible;
    for (const [key, value] of Object.entries(this)) {
      if (key.startsWith("__")) continue;
      if (hidden.has(key)) continue;
      if (visible !== undefined && visible.length > 0 && !visible.includes(key))
        continue;
      // Relation data props (eager-loaded) serialize as-is.
      out[key] = value instanceof Date ? value.toISOString() : value;
    }
    const appends = new Set([
      ...(options.appends ?? []),
      ...Object.keys(bound.computed),
    ]);
    for (const key of appends) {
      const fn = bound.computed[key];
      if (fn !== undefined) out[key] = fn(out);
    }
    return out;
  }
}

function pkWhere(
  binding: ReturnType<typeof resolveBinding>,
  instance: Record<string, unknown>
): Array<{
  kind: "basic";
  field: string;
  op: string;
  value: unknown;
  raw: boolean;
}> {
  const pkField = binding.fields.get(binding.pkColumn) ?? "id";
  return [
    {
      kind: "basic",
      field: pkField,
      op: "=",
      value: instance[pkField],
      raw: false,
    },
  ];
}

function pickData(
  instance: Record<string, unknown>,
  bound: BoundModel
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of dataKeys(bound)) {
    if (key in instance) out[key] = instance[key];
  }
  return out;
}

function toDriver(value: unknown): unknown {
  if (value instanceof Date) return value;
  if (typeof value === "bigint") return value;
  if (typeof value === "object" && value !== null) return JSON.stringify(value);
  return value;
}

/** Relation handle: `post.author.load()` (lazy; caches as own prop). */
function makeHandle(
  instance: Record<string, unknown>,
  relName: string
): { load(): Promise<unknown> } {
  return {
    load: async () => {
      const { bound } = internalsOf(instance);
      const { target, rows } = await loadRelationData(bound, relName, [
        instance,
      ]);
      const value = wrapValue(target, rows.get(0));
      Object.defineProperty(instance, relName, {
        value,
        enumerable: true,
        configurable: true,
        writable: true,
      });
      return value;
    },
  };
}

function wrapValue(target: BoundModel, value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value))
    return value.map((row) =>
      createInstance(target, row as Record<string, unknown>, true)
    );
  return createInstance(target, value as Record<string, unknown>, true);
}

/**
 * Create a hydrated instance: data as own props, API on the prototype,
 * relation handles as getters (shadowed by eager-loaded data), internals
 * non-enumerable.
 */
export function createInstance(
  bound: BoundModel,
  data: Record<string, unknown>,
  exists: boolean
): Record<string, unknown> & InstanceApi {
  const instance = Object.create(InstanceBase.prototype) as Record<
    string,
    unknown
  > &
    InstanceApi;
  Object.assign(instance, data);
  for (const relName of Object.keys(bound.ir.relations)) {
    if (relName in instance) continue;
    Object.defineProperty(instance, relName, {
      get() {
        return makeHandle(instance, relName);
      },
      enumerable: false,
      configurable: true,
    });
  }
  INTERNALS.set(instance, {
    bound,
    exists,
    original: snapshot(instance, bound),
    preSave: undefined,
  });
  return instance;
}

/** Resolve a field name or field-ref callback to a key. */
function resolveKey(
  ref: string | ((f: Record<string, string>) => string) | undefined
): string | undefined {
  if (ref === undefined) return undefined;
  if (typeof ref === "function") {
    const proxy = new Proxy({}, { get: (_, p) => p as string }) as Record<
      string,
      string
    >;
    return ref(proxy);
  }
  return ref;
}

/** Field-ref resolution: `keyof R | ((f) => key)` → key (proxy extraction). */
export function resolveFieldRef<R>(
  ref: keyof R | ((fields: Record<keyof R, keyof R>) => keyof R)
): keyof R {
  if (typeof ref === "function") {
    const proxy = new Proxy({} as Record<keyof R, keyof R>, {
      get: (_, p) => p as keyof R,
    });
    return (ref as (fields: Record<keyof R, keyof R>) => keyof R)(proxy);
  }
  return ref;
}
