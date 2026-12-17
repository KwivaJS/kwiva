// Schema-level derivation: `partial`, `pick`, `omit`, `merge` over Valibot
// object schemas and plain object shapes. Flat key lists use Valibot's own
// combinators (`v.partial`, `v.pick`, `v.omit`, `v.entriesFromObjects`); dot
// paths (`"profile.email"`) recurse into nested objects and rebuild with
// `v.object` when every entry stays a Valibot schema, or with the structural
// Standard Schema otherwise. Opaque Standard Schemas are rejected, never
// guessed at.

import { ValidationError } from "@kwivajs/core";
import * as v from "valibot";

import {
  allValibot,
  derivationError,
  fieldsOfShape,
  isPlainShape,
  isStructuralObject,
  isValibotObject,
  normalizeField,
  optionalField,
  structuralObjectFromEntries,
} from "./shape";
import type {
  DeepOmit,
  DeepPartial,
  DeepPick,
  DerivableSchema,
  DerivedSchema,
  MergeOutput,
  OutputOf,
  PartialOutput,
} from "./types";

type PathGroups = Map<string, true | string[]>;

/** Group dot paths by their first segment (`a.b`, `a.c` → a: [b, c]). */
function groupPaths(paths: readonly string[]): PathGroups {
  const groups: PathGroups = new Map();
  for (const path of paths) {
    const [head, ...rest] = path.split(".");
    if (head === undefined || head === "") continue;
    if (rest.length === 0) {
      groups.set(head, true);
      continue;
    }
    const existing = groups.get(head);
    if (existing === true) continue;
    groups.set(head, [...(existing ?? []), rest.join(".")]);
  }
  return groups;
}

function isFlat(keys: readonly string[]): boolean {
  return keys.every((key) => !key.includes("."));
}

function unknownKey(helper: string, key: string): ValidationError {
  return new ValidationError(
    `${helper}() cannot find key "${key}" in the schema`
  );
}

/** Drop unknown keys (omit) or reject them (pick/partial). */
function knownKeys(
  helper: string,
  entries: Record<string, unknown>,
  keys: readonly string[]
): string[] {
  const out: string[] = [];
  for (const key of keys) {
    const head = key.split(".")[0] ?? key;
    if (head in entries) out.push(key);
    else if (helper !== "omit") throw unknownKey(helper, key);
  }
  return out;
}

/** Re-derive a nested field, rejecting schemas we cannot introspect. */
function nested(helper: string, schema: unknown, tails: string[]): unknown {
  if (
    isValibotObject(schema) ||
    isPlainShape(schema) ||
    isStructuralObject(schema)
  ) {
    return derive(helper, schema as DerivableSchema, tails);
  }
  throw derivationError(helper, schema);
}

/** Rebuild entries as a valibot object when possible, else structural. */
function rebuild(entries: Record<string, unknown>): DerivedSchema {
  if (allValibot(entries)) {
    return v.object(entries as never) as DerivedSchema;
  }
  return structuralObjectFromEntries(entries);
}

/** Entry map for a schema, normalized so every field validates. */
function normalizedEntries(
  helper: string,
  schema: DerivableSchema
): Record<string, unknown> {
  const source =
    isValibotObject(schema) || isStructuralObject(schema)
      ? schema.entries
      : isPlainShape(schema)
        ? fieldsOfShape(schema)
        : undefined;
  if (source === undefined) throw derivationError(helper, schema);
  const entries: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(source)) {
    entries[key] = normalizeField(field);
  }
  return entries;
}

function native(
  helper: string,
  schema: DerivableSchema,
  keys: readonly string[]
): DerivedSchema | undefined {
  if (!isValibotObject(schema)) return undefined;
  if (helper === "partial") {
    return v.partial(schema as never, keys as never) as DerivedSchema;
  }
  if (helper === "pick") {
    return v.pick(schema as never, keys as never) as DerivedSchema;
  }
  return v.omit(schema as never, keys as never) as DerivedSchema;
}

function derive(
  helper: string,
  schema: DerivableSchema,
  keys?: readonly string[]
): DerivedSchema {
  if (
    !isValibotObject(schema) &&
    !isPlainShape(schema) &&
    !isStructuralObject(schema)
  ) {
    throw derivationError(helper, schema);
  }
  if (helper === "partial" && keys === undefined) {
    if (isValibotObject(schema)) {
      return v.partial(schema as never) as DerivedSchema;
    }
    const entries = normalizedEntries(helper, schema);
    for (const key of Object.keys(entries)) {
      entries[key] = optionalField(entries[key]);
    }
    return rebuild(entries);
  }
  if (keys === undefined) throw derivationError(helper, schema);
  const entries = normalizedEntries(helper, schema);
  const kept = knownKeys(helper, entries, keys);
  if (isFlat(kept)) {
    const direct = native(helper, schema, kept);
    return direct ?? deriveFlat(helper, entries, kept);
  }
  return deriveNested(helper, entries, groupPaths(kept));
}

function deriveFlat(
  helper: string,
  entries: Record<string, unknown>,
  keys: readonly string[]
): DerivedSchema {
  if (helper === "pick") {
    const picked: Record<string, unknown> = {};
    for (const key of keys) picked[key] = entries[key];
    return rebuild(picked);
  }
  const output: Record<string, unknown> = { ...entries };
  for (const key of keys) {
    if (helper === "omit") delete output[key];
    else output[key] = optionalField(entries[key]);
  }
  return rebuild(output);
}

function deriveNested(
  helper: string,
  entries: Record<string, unknown>,
  groups: PathGroups
): DerivedSchema {
  const output: Record<string, unknown> = { ...entries };
  for (const [head, tails] of groups) {
    if (tails === true) {
      if (helper === "omit") delete output[head];
      else if (helper === "partial")
        output[head] = optionalField(entries[head]);
    } else {
      output[head] = nested(helper, entries[head], tails);
    }
  }
  if (helper !== "pick") return rebuild(output);
  const picked: Record<string, unknown> = {};
  for (const head of groups.keys()) picked[head] = output[head];
  return rebuild(picked);
}

export function partialSchema<S extends DerivableSchema>(
  schema: S
): DerivedSchema<PartialOutput<OutputOf<S>>>;
export function partialSchema<
  S extends DerivableSchema,
  const K extends readonly string[],
>(schema: S, keys: K): DerivedSchema<DeepPartial<OutputOf<S>, K>>;
export function partialSchema(
  schema: DerivableSchema,
  keys?: readonly string[]
): DerivedSchema {
  return derive("partial", schema, keys) as DerivedSchema;
}

export function pickSchema<
  S extends DerivableSchema,
  const K extends readonly string[],
>(schema: S, keys: K): DerivedSchema<DeepPick<OutputOf<S>, K>>;
export function pickSchema(
  schema: DerivableSchema,
  keys: readonly string[]
): DerivedSchema {
  return derive("pick", schema, keys);
}

export function omitSchema<
  S extends DerivableSchema,
  const K extends readonly string[],
>(schema: S, keys: K): DerivedSchema<DeepOmit<OutputOf<S>, K>>;
export function omitSchema(
  schema: DerivableSchema,
  keys: readonly string[]
): DerivedSchema {
  return derive("omit", schema, keys);
}

export function mergeSchema<
  B extends DerivableSchema,
  P extends DerivableSchema,
>(base: B, patch: P): DerivedSchema<MergeOutput<OutputOf<B>, OutputOf<P>>>;
export function mergeSchema(
  base: DerivableSchema,
  patch: DerivableSchema
): DerivedSchema {
  if (isValibotObject(base) && isValibotObject(patch)) {
    return v.object(
      v.entriesFromObjects([base, patch] as never)
    ) as DerivedSchema;
  }
  const entries = { ...normalizedEntries("merge", base) };
  for (const [key, field] of Object.entries(
    normalizedEntries("merge", patch)
  )) {
    entries[key] = field;
  }
  return rebuild(entries);
}
