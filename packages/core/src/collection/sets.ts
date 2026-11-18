// Set-like operations for Collection that native JS arrays don't cover
// (or cover only with awkward key/collision semantics).

import { looseEqual, selectKey, type KeySelector } from "./types";

function identity(value: unknown): unknown {
  return value;
}

/** Values present in `items` but absent in `other` (loose comparison). */
export function diff<T>(
  items: T[],
  other: readonly unknown[],
  key?: KeySelector<T>
): T[] {
  const values = other.map((item) =>
    key === undefined ? item : selectKey(item as T, key)
  );
  return items.filter(
    (item) =>
      !values.some((value) =>
        looseEqual(value, key === undefined ? item : selectKey(item, key))
      )
  );
}

/** Values present in both (loose comparison), preserving this order. */
export function intersect<T>(
  items: T[],
  other: readonly unknown[],
  key?: KeySelector<T>
): T[] {
  const values = other.map((item) =>
    key === undefined ? item : selectKey(item as T, key)
  );
  return items.filter((item) =>
    values.some((value) =>
      looseEqual(value, key === undefined ? item : selectKey(item, key))
    )
  );
}

/** Merge arrays/objects: matching string keys overwrite, numeric keys append. */
export function merge<T>(items: T[], other: readonly T[]): T[] {
  return [...items, ...other];
}

/** Union: existing keys retain their original values. */
export function union<T>(
  items: T[],
  other: readonly T[],
  key: KeySelector<T>
): T[] {
  const seen = new Set(items.map((item) => selectKey(item, key)));
  return [...items, ...other.filter((item) => !seen.has(selectKey(item, key)))];
}

/** Only entries whose keys appear in `keys`. */
export function only<T>(
  items: T[],
  keys: readonly unknown[],
  key: KeySelector<T>
): T[] {
  const wanted = new Set(keys);
  return items.filter((item) => wanted.has(selectKey(item, key)));
}

/** Entries whose keys do not appear in `keys`. */
export function except<T>(
  items: T[],
  keys: readonly unknown[],
  key: KeySelector<T>
): T[] {
  const unwanted = new Set(keys);
  return items.filter((item) => !unwanted.has(selectKey(item, key)));
}

/** Dedupe by value or key selector; first occurrence wins. */
export function unique<T>(
  items: T[],
  key: KeySelector<T> = identity as KeySelector<T>
): T[] {
  const seen = new Set<unknown>();
  const result: T[] = [];
  for (const item of items) {
    const value = selectKey(item, key);
    if (seen.has(value)) continue;
    seen.add(value);
    result.push(item);
  }
  return result;
}

/** Laravel `where` with key path and optional operator. */
export function where<T>(
  items: T[],
  keyPath: KeySelector<T>,
  operatorOrValue: unknown,
  maybeValue?: unknown
): T[] {
  const hasOperator = maybeValue !== undefined;
  const operator = hasOperator ? String(operatorOrValue) : "==";
  const target = hasOperator ? maybeValue : operatorOrValue;
  return items.filter((item) => {
    const actual = selectKey(item, keyPath);
    switch (operator) {
      case "===":
      case "=":
        return actual === target;
      case "!==":
      case "<>":
        return actual !== target;
      case "==":
        return looseEqual(actual, target);
      case "!=":
        return !looseEqual(actual, target);
      case ">":
        return (actual as number) > (target as number);
      case ">=":
        return (actual as number) >= (target as number);
      case "<":
        return (actual as number) < (target as number);
      case "<=":
        return (actual as number) <= (target as number);
      default:
        return false;
    }
  });
}
