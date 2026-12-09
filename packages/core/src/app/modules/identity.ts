// Module identity (ADR-0108).
//
// Every consumer names a unit differently, so scope is projected per kind
// (see `projections.ts`) instead of being a global rename. This file owns the
// two primitive spellings:
//
//   dedupe key : "blog:PostsController"   (scope:name, unique per scope)
//   display    : "blog.PostsController"   (route ids, service keys, logs)

import type { ScopedRegisteredUnit } from "./types";

/** Key used to dedupe units inside one assembly. */
export function unitKey(unit: {
  readonly name: string;
  readonly module?: { readonly name: string };
}): string {
  return unit.module === undefined
    ? unit.name
    : `${unit.module.name}:${unit.name}`;
}

/** Scoped display name used where the consumer supports namespacing. */
export function scopedName(unit: {
  readonly name: string;
  readonly module?: { readonly name: string };
}): string {
  return unit.module === undefined
    ? unit.name
    : `${unit.module.name}.${unit.name}`;
}

/** Human-readable source for errors. */
export function unitSource(unit: ScopedRegisteredUnit): string {
  return unit.module === undefined
    ? unit.source
    : `${unit.source} (module "${unit.module.name}")`;
}
