// Generic value helpers shared by every package.
//
// These are deliberately small and dependency-free: packages import them
// from `@kwivajs/core` instead of re-declaring local `isRecord`/`toArray`
// copies. Nothing is written to globalThis.

/** True when `value` is neither null nor undefined (narrows away both). */
export function isDefined<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/** True when `value` is null or undefined. */
export function isNil(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

/** True for promise-like values (`{ then(): ... }`). */
export function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

/** The first value of a possibly repeated parameter. */
export function first<T>(value: T | readonly T[] | undefined): T | undefined {
  return Array.isArray(value) ? value[0] : (value as T | undefined);
}

/**
 * Wrap a single value or spread a list: `toArray(undefined) === []`,
 * `toArray("a") === ["a"]`, `toArray(["a", "b"]) === ["a", "b"]`.
 * Always returns a fresh array.
 */
export function toArray<T>(value: T | readonly T[] | null | undefined): T[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? [...value] : [value as T];
}

/** Copy `source` keeping only `keys` that are present. */
export function pick<T extends object, K extends keyof T>(
  source: T,
  keys: readonly K[]
): Pick<T, K> {
  const result = {} as Pick<T, K>;
  for (const key of keys) {
    if (key in source) result[key] = source[key];
  }
  return result;
}

/** Copy `source` without `keys`. */
export function omit<T extends object, K extends keyof T>(
  source: T,
  keys: readonly K[]
): Omit<T, K> {
  const result = { ...source };
  for (const key of keys) delete result[key];
  return result as Omit<T, K>;
}

/**
 * Run `fn` at most once and cache its result. Later calls return the cached
 * value even when the arguments differ.
 */
export function once<A extends unknown[], R>(
  fn: (...args: A) => R
): (...args: A) => R {
  let called = false;
  let result!: R;
  return (...args: A): R => {
    if (!called) {
      called = true;
      result = fn(...args);
    }
    return result;
  };
}
