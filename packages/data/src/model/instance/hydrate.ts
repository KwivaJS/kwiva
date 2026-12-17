// Instance hydration: mass-assignment filters, default stamping, relation
// handles, and the instance factory.

import type { BoundModel } from "../types";
import { applyReadCasts, applyWriteCasts } from "../casts";
import { applyMutators } from "../derived";
import { loadRelationData } from "../../relations/loader";
import { targetFor } from "../../relations/shared";
import { InstanceBase } from "./base";
import type { InstanceApi } from "./base";
import { snapshot } from "./diff";
import { internalsOf, setInternals } from "./internals";
import { makeManyToManyHandle } from "./pivot";

/** Mass-assignment filter (Eloquent `$fillable`/`$guarded`; guarded wins). */
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function filterInput(
  bound: BoundModel,
  data: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (UNSAFE_KEYS.has(key)) continue;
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

/** Mutators + write casts — the encoding half of the attribute pipeline. */
export function prepareWrite(
  bound: BoundModel,
  data: Record<string, unknown>
): Record<string, unknown> {
  applyMutators(bound.mutators, data);
  applyWriteCasts(bound.casts, data);
  return data;
}

/** Load + cache one relation on an instance (shared by handles/loadMissing). */
export async function loadRelation(
  instance: Record<string, unknown>,
  relName: string
): Promise<unknown> {
  const { bound } = internalsOf(instance);
  const loaded = await loadRelationData(bound, relName, [instance]);
  const target = targetFor(loaded, 0);
  const value =
    target !== undefined ? wrapValue(target, loaded.rows.get(0)) : null;
  Object.defineProperty(instance, relName, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
  return value;
}

/**
 * Relation handle: `post.author.load()` for every kind, plus pivot writes
 * (`attach`/`detach`/`sync`/`toggle`) on manyToMany.
 */
function makeHandle(
  instance: Record<string, unknown>,
  relName: string,
  type: string
): unknown {
  const load = () => loadRelation(instance, relName);
  return type === "manyToMany"
    ? makeManyToManyHandle(instance, relName, load)
    : { load };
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
 * Per-model prototype: relation handles as getters defined once per model,
 * not once per hydrated instance. Eager-loaded values become own properties
 * and shadow these getters naturally.
 */
const modelPrototypes = new WeakMap<BoundModel, object>();

function prototypeOf(bound: BoundModel): object {
  const cached = modelPrototypes.get(bound);
  if (cached !== undefined) return cached;
  const proto = Object.create(InstanceBase.prototype) as object;
  for (const [relName, rel] of Object.entries(bound.ir.relations)) {
    Object.defineProperty(proto, relName, {
      get(this: Record<string, unknown>) {
        return makeHandle(this, relName, rel.type);
      },
      enumerable: false,
      configurable: true,
    });
  }
  // Accessors are per model, not per row: define them once on the prototype.
  // Own data properties shadow them; serialization adds them explicitly.
  for (const [name, fn] of Object.entries(bound.accessors ?? {})) {
    Object.defineProperty(proto, name, {
      get(this: Record<string, unknown>) {
        return fn(this);
      },
      enumerable: true,
      configurable: true,
    });
  }
  modelPrototypes.set(bound, proto);
  return proto;
}

/**
 * Create a hydrated instance: data as own props, API on the prototype,
 * relation handles as prototype getters (shadowed by eager-loaded data),
 * internals non-enumerable.
 */
export function createInstance(
  bound: BoundModel,
  data: Record<string, unknown>,
  exists: boolean
): Record<string, unknown> & InstanceApi {
  const instance = Object.create(prototypeOf(bound)) as Record<
    string,
    unknown
  > &
    InstanceApi;
  applyReadCasts(bound.casts, data);
  Object.assign(instance, data);
  setInternals(instance, {
    bound,
    exists,
    original: snapshot(instance, bound),
    preSave: undefined,
  });
  return instance;
}
