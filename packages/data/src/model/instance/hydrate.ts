// Instance hydration: mass-assignment filters, default stamping, relation
// handles, and the instance factory.

import type { BoundModel } from "../types";
import { applyReadCasts, applyWriteCasts } from "../casts";
import { applyMutators, attachAccessors } from "../derived";
import { loadRelationData } from "../../relations/loader";
import { targetFor } from "../../relations/shared";
import { InstanceBase } from "./base";
import type { InstanceApi } from "./base";
import { snapshot } from "./diff";
import { internalsOf, setInternals } from "./internals";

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

/** Relation handle: `post.author.load()` (lazy; caches as own prop). */
function makeHandle(
  instance: Record<string, unknown>,
  relName: string
): { load(): Promise<unknown> } {
  return { load: () => loadRelation(instance, relName) };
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
  applyReadCasts(bound.casts, data);
  Object.assign(instance, data);
  attachAccessors(instance, bound.accessors);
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
  setInternals(instance, {
    bound,
    exists,
    original: snapshot(instance, bound),
    preSave: undefined,
  });
  return instance;
}
