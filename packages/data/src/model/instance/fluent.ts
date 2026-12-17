// Fluent instance helpers — refresh / replicate / loadMissing /
// associate / dissociate (Eloquent parity, R2b Wave 1).

import type { BoundModel } from "../types";
import { NotFoundError } from "@kwivajs/core";
import { emptyState, resolveBinding, runSelect } from "../../query/compiler";
import { getDb } from "../../runtime";
import type { AnyInstance } from "./base";
import { snapshot } from "./diff";
import { primaryKeyField } from "../concerns/partition";
import { createInstance, loadRelation } from "./hydrate";
import { dataKeys, internalsOf, setInternals } from "./internals";
import { pkWhere } from "./keys";

const VOLATILE = new Set(["createdAt", "updatedAt", "deletedAt"]);

/** Re-read the row by PK and overwrite the instance in place. */
export async function refreshInstance(instance: AnyInstance): Promise<void> {
  const { bound } = internalsOf(instance);
  const binding = resolveBinding(bound);
  const state = emptyState();
  state.wheres = pkWhere(binding, instance);
  const rows = await runSelect(getDb(), binding, state);
  const fresh = rows[0];
  if (fresh === undefined) throw new NotFoundError("No record found");
  // Own enumerable keys are the data surface; relation getters are
  // non-enumerable and survive the sweep.
  for (const key of Object.keys(instance)) delete instance[key];
  Object.assign(instance, fresh);
  setInternals(instance, {
    bound,
    exists: true,
    original: snapshot(instance, bound),
    preSave: undefined,
  });
}

/** Copy the row into a new unsaved instance (PK + volatile fields dropped). */
export function replicateInstance(
  instance: AnyInstance,
  except: string[] = []
): AnyInstance {
  const { bound } = internalsOf(instance);
  const pk = primaryKeyField(bound.ir);
  const skip = new Set([pk, ...VOLATILE, ...except]);
  const data: Record<string, unknown> = {};
  for (const key of dataKeys(bound)) {
    if (skip.has(key) || !(key in instance)) continue;
    data[key] = (instance as Record<string, unknown>)[key];
  }
  return createInstance(bound, data, false) as AnyInstance;
}

/** Load a relation only when it is not already materialized. */
export async function loadMissing(
  instance: AnyInstance,
  relName: string
): Promise<unknown> {
  const descriptor = Object.getOwnPropertyDescriptor(instance, relName);
  if (descriptor !== undefined && "value" in descriptor) {
    return descriptor.value;
  }
  return loadRelation(instance, relName);
}

/** Set a belongsTo FK (`post.associate("author", userId)`). */
export function associate(
  instance: AnyInstance,
  relName: string,
  id: string | null
): void {
  const { bound } = internalsOf(instance);
  requireBelongsTo(bound, relName);
  (instance as Record<string, unknown>)[`${relName}Id`] = id;
}

/** Clear a belongsTo FK (`post.dissociate("author")`). */
export function dissociate(instance: AnyInstance, relName: string): void {
  associate(instance, relName, null);
}

function requireBelongsTo(bound: BoundModel, relName: string): void {
  const rel = bound.ir.relations[relName];
  if (rel === undefined) {
    throw new Error(`unknown relation "${relName}"`);
  }
  if (rel.type !== "belongsTo") {
    throw new Error(
      `associate/dissociate require a belongsTo relation ("${relName}" is ${rel.type})`
    );
  }
}
