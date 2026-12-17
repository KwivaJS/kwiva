// Model registry — binds `defineModel` results to their const identity.
//
// `defineModel` cannot see its own const name, so discovery calls the model's
// `bindName` with the exported const name. Programmatic models that are not
// discovered pass `{ name }` to `defineModel`. Relation targets resolve
// through this registry (exact match, then case-insensitive fallback).
//
// The registry is intentionally opaque (`object`, not `Model`): the `Model`
// type is invariant in its field generics, so specific models are not
// assignable to a general `Model` parameter. Binding state travels on the
// model itself (`bindName`), read back via `boundOf`.

import { toSnakeCase } from "@kwivajs/core";
import pluralize from "pluralize";

import type { BoundModel } from "./types";

const byName = new Map<string, object>();
const bindings = new WeakMap<object, BoundModel>();

/** Bind a defined model to its runtime state (called by `defineModel`). */
export function bindModel(model: object, bound: BoundModel): void {
  bindings.set(model, bound);
}

/** The bound runtime state for a defined model (used by relations/rest). */
export function boundOf(model: object): BoundModel | undefined {
  return bindings.get(model);
}

/** Derive the table name from a model's const name (`BlogPost` → `blog_posts`). */
export function tableFor(name: string): string {
  return toSnakeCase(pluralize(name));
}

function normalize(name: string): string {
  return name.toLowerCase();
}

/** Recursively freeze the compiled IR (it is a contract, not runtime state). */
function deepFreeze<T>(value: T, seen = new WeakSet<object>()): T {
  if (typeof value !== "object" || value === null) return value;
  if (seen.has(value)) return value;
  seen.add(value);
  for (const item of Object.values(value as Record<string, unknown>))
    deepFreeze(item, seen);
  return Object.freeze(value);
}

/** Bind a model under its const name; stamps `name` + `table`. Idempotent. */
export function bindModelName(name: string, model: object): void {
  const bound = bindings.get(model);
  if (bound === undefined) {
    throw new Error(`model "${name}" was not created by defineModel`);
  }
  const key = normalize(name);
  const existing = byName.get(key);
  if (existing !== undefined && existing !== model) {
    throw new Error(
      `model "${name}" is already registered by another definition`
    );
  }
  if (bound.name !== undefined && bound.name !== name) {
    throw new Error(
      `model is already bound as "${bound.name}" — cannot rebind as "${name}"`
    );
  }
  byName.set(key, model);
  byName.set(name, model);
  bound.name = name;
  bound.table = tableFor(name);
  // Registration is the point after which the IR is a read-only contract:
  // fluent `.index()`/`.unique()` must run before discovery binds the model.
  deepFreeze(bound.ir);
}

/** Resolve a relation target to its model (exact, then case-insensitive). */
export function resolveModel(name: string): object {
  const found = byName.get(name) ?? byName.get(normalize(name));
  if (found === undefined) {
    const known =
      [...new Set([...byName.keys()])].sort().join(", ") || "(none)";
    throw new Error(`unknown model "${name}" — registered models: ${known}`);
  }
  return found;
}

/** All registered models (registration order, deduplicated). */
export function registeredModels(): object[] {
  const seen = new Set<object>();
  const out: object[] = [];
  for (const model of byName.values()) {
    if (!seen.has(model)) {
      seen.add(model);
      out.push(model);
    }
  }
  return out;
}

/** Clear the registry and bound names (tests only — fresh registry per file). */
export function resetRegistry(): void {
  for (const model of new Set(byName.values())) {
    const bound = bindings.get(model);
    if (bound === undefined) continue;
    bound.name = undefined;
    bound.table = undefined;
  }
  byName.clear();
}

export type { BoundModel };
