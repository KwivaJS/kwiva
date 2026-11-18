// `toJSON` serialization honoring hidden/visible/appends.

import type { AnyInstance } from "./base";
import { internalsOf } from "./internals";

export function serializeInstance(
  instance: AnyInstance
): Record<string, unknown> {
  const { bound } = internalsOf(instance);
  const options = bound.ir.options;
  const out: Record<string, unknown> = {};
  const hidden = new Set(options.hidden ?? []);
  const visible = options.visible;
  for (const [key, value] of Object.entries(instance)) {
    if (key.startsWith("__")) continue;
    if (hidden.has(key)) continue;
    if (visible !== undefined && visible.length > 0 && !visible.includes(key))
      continue;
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
