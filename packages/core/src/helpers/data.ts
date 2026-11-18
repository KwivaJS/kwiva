// Ambient data helpers: `data_get`, `data_set`, `data_fill`, `data_forget`,
// `head`, `last` (Collections/helpers.php + Support/helpers.php). All accept
// plain objects/arrays; mutation helpers mutate the supplied container, as in
// Laravel. Dot paths, `*` wildcards and `{first}`/`{last}` are shared with the
// collection layer through `./dot`.

import {
  forgetPath,
  getPath,
  hasPath,
  parsePath,
  setPath,
  walkPath,
  type Path,
  type PathSegment,
} from "./dot";

function isContainer(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function defaultOf(defaultValue: unknown): unknown {
  return typeof defaultValue === "function"
    ? (defaultValue as () => unknown)()
    : defaultValue;
}

/** Read a dot-path value from an array or object, with optional default. */
export function dataGet(
  data: unknown,
  path: Path,
  defaultValue: unknown = null
): unknown {
  const segments = parsePath(path);
  const found = walkPath(data, path).filter((value) => value !== undefined);
  const wildcard = segments.some((segment) => segment.kind === "wildcard");
  if (wildcard) return found;
  return found.length === 0 ? defaultOf(defaultValue) : found[0];
}

/** True when `path` exists, even if its value is `null` or `false`. */
export function dataHas(data: unknown, path: Path): boolean {
  return hasPath(data, path);
}

function concreteKeys(
  target: Record<string, unknown>,
  segment: PathSegment
): string[] {
  if (segment.kind === "key") return [segment.key];
  const keys = Object.keys(target);
  if (segment.kind === "first") return keys.slice(0, 1);
  if (segment.kind === "last") return keys.slice(-1);
  return keys;
}

function setWalk(
  target: Record<string, unknown>,
  segments: PathSegment[],
  value: unknown,
  overwrite: boolean
): void {
  const segment = segments[0];
  if (segment === undefined) return;
  for (const key of concreteKeys(target, segment)) {
    if (segments.length === 1) {
      if (overwrite || !Object.prototype.hasOwnProperty.call(target, key)) {
        target[key] = value;
      }
      continue;
    }
    const existing = target[key];
    const next: Record<string, unknown> = isContainer(existing)
      ? existing
      : (target[key] = {});
    setWalk(next, segments.slice(1), value, overwrite);
  }
}

/** Set a dot-path value (creating intermediate objects), with wildcards. */
export function dataSet(
  data: Record<string, unknown>,
  path: Path,
  value: unknown,
  overwrite = true
): void {
  setWalk(data, parsePath(path), value, overwrite);
}

/** Fill missing dot-path values only (`overwrite: false`). */
export function dataFill(
  data: Record<string, unknown>,
  path: Path,
  value: unknown
): void {
  dataSet(data, path, value, false);
}

function forgetWalk(
  target: Record<string, unknown>,
  segments: PathSegment[]
): boolean {
  const segment = segments[0];
  if (segment === undefined) return false;
  let removed = false;
  for (const key of concreteKeys(target, segment)) {
    if (segments.length === 1) {
      if (Object.prototype.hasOwnProperty.call(target, key)) {
        delete target[key];
        removed = true;
      }
      continue;
    }
    const next = target[key];
    if (isContainer(next))
      removed = forgetWalk(next, segments.slice(1)) || removed;
  }
  return removed;
}

/** Remove a dot-path key (supports wildcards); returns whether anything went. */
export function dataForget(data: Record<string, unknown>, path: Path): boolean {
  return forgetWalk(data, parsePath(path));
}

/** First element of an array, or `false` on empty (Laravel's `head`). */
export function head<T>(array: readonly T[]): T | false {
  return array[0] ?? false;
}

/** Last element of an array, or `false` on empty (Laravel's `last`). */
export function last<T>(array: readonly T[]): T | false {
  return array[array.length - 1] ?? false;
}

// Re-export the literal-path primitives for callers that don't need wildcards.
export { forgetPath, getPath, hasPath, setPath };
