// Dot-notation path engine shared by the ambient data helpers and collect().
//
// Laravel's `data_get` accepts array paths, dot paths, `*` wildcards and the
// `{first}` / `{last}` placeholders. This module owns that grammar so the
// helpers and the collection layer cannot drift apart.

export type Path = string | readonly (string | number)[];

export interface PathSegment {
  /** A literal key, a numeric array index, a wildcard, or a placeholder. */
  key: string;
  kind: "key" | "wildcard" | "first" | "last";
}

const PLACEHOLDERS: Record<string, PathSegment["kind"]> = {
  "*": "wildcard",
  "{first}": "first",
  "{last}": "last",
};

/** Split a Laravel-style dot path into typed segments. */
export function parsePath(path: Path): PathSegment[] {
  const parts = Array.isArray(path) ? path : String(path).split(".");
  return parts.map((part) => {
    const key = String(part);
    return { key, kind: PLACEHOLDERS[key] ?? "key" };
  });
}

function isIndex(value: unknown): value is number {
  return typeof value === "number";
}

/** Read a literal key from arrays (numeric strings) or objects (string keys). */
function readKey(target: unknown, key: string): unknown {
  if (target === null || typeof target !== "object") return undefined;
  if (Array.isArray(target)) {
    if (/^\d+$/.test(key)) return target[Number(key)];
    return undefined;
  }
  return (target as Record<string, unknown>)[key];
}

function hasKey(target: unknown, key: string): boolean {
  if (target === null || typeof target !== "object") return false;
  if (Array.isArray(target)) {
    return /^\d+$/.test(key) && Number(key) < target.length;
  }
  return Object.prototype.hasOwnProperty.call(target, key);
}

function indices(target: unknown): number[] {
  if (Array.isArray(target)) return target.map((_, index) => index);
  if (target !== null && typeof target === "object") {
    return Object.keys(target as object)
      .map(Number)
      .filter(isIndex);
  }
  return [];
}

function keysOf(target: unknown): string[] {
  if (target !== null && typeof target === "object") {
    return Object.keys(target as object);
  }
  return [];
}

/** Resolve one segment into zero or more concrete values. */
function step(target: unknown, segment: PathSegment): unknown[] {
  switch (segment.kind) {
    case "key":
      return [readKey(target, segment.key)];
    case "wildcard": {
      const keys = keysOf(target);
      return keys.map((key) => readKey(target, key));
    }
    case "first": {
      const indexes = indices(target);
      return indexes.length === 0 ? [] : [readKey(target, String(indexes[0]))];
    }
    case "last": {
      const indexes = indices(target);
      return indexes.length === 0
        ? []
        : [readKey(target, String(indexes[indexes.length - 1]))];
    }
  }
}

/**
 * Walk a path over a value, returning every reachable leaf. Wildcards and
 * placeholders fan out; a missing literal key produces a single `undefined`
 * (so `dataGet` can apply its default once per missing path).
 */
export function walkPath(target: unknown, path: Path): unknown[] {
  let current: unknown[] = [target];
  for (const segment of parsePath(path)) {
    const next: unknown[] = [];
    for (const value of current) {
      for (const result of step(value, segment)) next.push(result);
    }
    current = next;
    if (current.length === 0) break;
  }
  return current;
}

/** Read the first value reachable at `path`. */
export function getPath(target: unknown, path: Path): unknown {
  return walkPath(target, path)[0];
}

/** True when at least one concrete value exists at `path`. */
export function hasPath(target: unknown, path: Path): boolean {
  const segments = parsePath(path);
  let current: Array<{ value: unknown; exists: boolean }> = [
    { value: target, exists: true },
  ];
  for (const segment of segments) {
    const next: Array<{ value: unknown; exists: boolean }> = [];
    for (const { value, exists } of current) {
      if (!exists) continue;
      if (segment.kind !== "key") {
        for (const found of step(value, segment)) {
          next.push({ value: found, exists: found !== undefined });
        }
        continue;
      }
      next.push({
        value: readKey(value, segment.key),
        exists: hasKey(value, segment.key),
      });
    }
    current = next;
    if (current.length === 0) break;
  }
  return current.some((entry) => entry.exists);
}

/** Assign at a literal path, creating intermediate plain objects as needed. */
export function setPath(
  target: Record<string, unknown>,
  path: Path,
  value: unknown,
  overwrite = true
): void {
  const segments = parsePath(path);
  if (segments.length === 0) return;
  let cursor: Record<string, unknown> = target;
  for (const segment of segments.slice(0, -1)) {
    const key = segment.key;
    const existing = cursor[key];
    if (existing === null || typeof existing !== "object") {
      cursor[key] = {};
    }
    cursor = cursor[key] as Record<string, unknown>;
  }
  const last = segments[segments.length - 1]!;
  if (overwrite || !hasKey(cursor, last.key)) cursor[last.key] = value;
}

/** Delete a literal path; returns true when a key was removed. */
export function forgetPath(
  target: Record<string, unknown>,
  path: Path
): boolean {
  const segments = parsePath(path);
  if (segments.length === 0) return false;
  let cursor: Record<string, unknown> = target;
  for (const segment of segments.slice(0, -1)) {
    const next = readKey(cursor, segment.key);
    if (next === null || typeof next !== "object") return false;
    cursor = next as Record<string, unknown>;
  }
  const last = segments[segments.length - 1]!;
  if (!hasKey(cursor, last.key)) return false;
  delete cursor[last.key];
  return true;
}
