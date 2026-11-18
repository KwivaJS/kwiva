// Shared types for the curated Collection (Laravel Enumerable subset).
// Native-JS equivalents are intentionally omitted — see ADR-0023.

export type Comparator<T> = (a: T, b: T) => number;

export interface KeyValue<K, V> {
  key: K;
  value: V;
}

export type KeySelector<T> = string | ((item: T) => unknown);

export type Grouped<K, T> = Map<K, T[]>;

export function isKeySelector<T>(
  selector: unknown
): selector is (item: T) => unknown {
  return typeof selector === "function";
}

export function selectKey<T>(item: T, selector: KeySelector<T>): unknown {
  if (isKeySelector<T>(selector)) return selector(item);
  if (selector.includes(".")) {
    let cursor: unknown = item;
    for (const part of selector.split(".")) {
      if (cursor === null || typeof cursor !== "object") return undefined;
      cursor = (cursor as Record<string, unknown>)[part];
    }
    return cursor;
  }
  if (item !== null && typeof item === "object") {
    return (item as Record<string, unknown>)[selector];
  }
  return undefined;
}

export function looseEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || a === undefined || b === null || b === undefined) {
    return a == null && b == null;
  }
  if (typeof a === "object" || typeof b === "object") return false;
  // Laravel's `==` semantics for scalars: numeric-looking strings coerce.
  return (
    String(a) === String(b) || (a === "" && b === 0) || (b === "" && a === 0)
  );
}

export function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}
