// Key + field-reference resolution for instances.

import type { ResolvedBinding, WhereNode } from "../../query/compiler";
import type { BoundModel } from "../types";
import { dataKeys } from "./internals";

export function pkWhere(
  binding: ResolvedBinding,
  instance: Record<string, unknown>
): WhereNode[] {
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

export function pickData(
  instance: Record<string, unknown>,
  bound: BoundModel
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of dataKeys(bound)) {
    if (key in instance) out[key] = instance[key];
  }
  return out;
}

/** Resolve a field name or field-ref callback to a key. */
export function resolveKey(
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
