// Structural transforms that produce new arrays from nested input.

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Laravel `dot`: flatten nested objects/arrays to dot-notation keys. */
export function dot(value: unknown, prefix = ""): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!isPlainObject(value) && !Array.isArray(value)) return out;
  for (const [key, child] of Object.entries(value)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (isPlainObject(child) || Array.isArray(child)) {
      if (Object.keys(child).length === 0) {
        out[path] = child;
      } else {
        Object.assign(out, dot(child, path));
      }
    } else {
      out[path] = child;
    }
  }
  return out;
}

/** Laravel `undot`: inverse of `dot`. */
export function undot(
  flattened: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [path, value] of Object.entries(flattened)) {
    const parts = path.split(".");
    let cursor = result;
    for (const part of parts.slice(0, -1)) {
      const existing = cursor[part];
      if (!isPlainObject(existing)) cursor[part] = {};
      cursor = cursor[part] as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]!] = value;
  }
  return result;
}

/** Laravel `collapse`: flatten one level of nested arrays/Collections. */
export function collapse(items: readonly unknown[]): unknown[] {
  const out: unknown[] = [];
  for (const item of items) {
    if (Array.isArray(item)) out.push(...item);
    else if (item instanceof Map) out.push(...item.values());
    else out.push(item);
  }
  return out;
}

/** Laravel `flip`: swap keys and values (objects only). */
export function flip(item: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(item)) {
    out[String(value)] = key;
  }
  return out;
}

/** Laravel `pad`: pad to size; negative pads at the start. */
export function pad<T>(items: T[], size: number, value: T): T[] {
  if (Math.abs(size) <= items.length) return items.slice();
  const padding = Array<T>(Math.abs(size) - items.length).fill(value);
  return size < 0 ? [...padding, ...items] : [...items, ...padding];
}
