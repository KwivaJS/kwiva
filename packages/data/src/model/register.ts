// Model registry — binds `defineModel` results to their const identity.
//
// `defineModel` cannot see its own const name, so models register by name at
// discovery/boot time (M3) or explicitly in tests. Relation targets resolve
// through this registry (exact match, then case-insensitive fallback).
//
// The registry is intentionally opaque (`object`, not `Model`): the `Model`
// type is invariant in its field generics, so specific models are not
// assignable to a general `Model` parameter. Binding state travels on the
// model itself (`bindName`), read back via `boundOf`.

import { toSnakeCase } from "@kwiva/core";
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

/** Register a model under its const name; stamps `name` + `table`. Idempotent. */
export function registerModel(name: string, model: object): void {
  const key = normalize(name);
  const existing = byName.get(key);
  if (existing !== undefined && existing !== model) {
    throw new Error(
      `model "${name}" is already registered by another definition`
    );
  }
  byName.set(key, model);
  byName.set(name, model);
  const bound = (model as { bindName?: (name: string) => void }).bindName;
  if (typeof bound === "function") {
    (model as { bindName: (name: string) => void }).bindName(name);
  }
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

/** Clear the registry (tests only — each test file gets a fresh registry). */
export function resetRegistry(): void {
  byName.clear();
}

export type { BoundModel };
