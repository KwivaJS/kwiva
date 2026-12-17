// `toJSON` serialization honoring hidden/visible/appends.

import type { AnyInstance } from "./base";
import { internalsOf } from "./internals";

/** JSON-safe attribute value: dates become ISO strings, bigints strings. */
function serializeValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  // JSON.stringify throws on bigint; keep the full precision as text.
  if (typeof value === "bigint") return value.toString();
  return value;
}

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
    out[key] = serializeValue(value);
  }
  // Accessors live on the model prototype; own data shadows them. Include
  // the visible ones explicitly (prototype getters are not own entries).
  for (const name of Object.keys(bound.accessors ?? {})) {
    if (Object.prototype.hasOwnProperty.call(instance, name)) continue;
    if (hidden.has(name)) continue;
    if (visible !== undefined && visible.length > 0 && !visible.includes(name))
      continue;
    out[name] = serializeValue(instance[name]);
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
