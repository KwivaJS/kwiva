// Aggregation helpers for Collection — the key-aware methods native JS
// arrays cannot express directly.

import { selectKey, compareValues, type KeySelector } from "./types";

function numbers<T>(items: T[], key?: KeySelector<T>): number[] {
  return items
    .map((item) => (key === undefined ? item : selectKey(item, key)))
    .filter(
      (value): value is number =>
        typeof value === "number" && !Number.isNaN(value)
    );
}

export function sum<T>(items: T[], key?: KeySelector<T>): number {
  return numbers(items, key).reduce((total, value) => total + value, 0);
}

export function avg<T>(items: T[], key?: KeySelector<T>): number | null {
  const values = numbers(items, key);
  return values.length === 0 ? null : sum(values) / values.length;
}

export function min<T>(items: T[], key?: KeySelector<T>): T | undefined {
  const values = items.filter(
    (item) => (key === undefined ? item : selectKey(item, key)) !== undefined
  );
  if (values.length === 0) return undefined;
  return values.reduce((best, item) =>
    compareValues(
      key === undefined ? item : selectKey(item, key),
      key === undefined ? best : selectKey(best, key)
    ) < 0
      ? item
      : best
  );
}

export function max<T>(items: T[], key?: KeySelector<T>): T | undefined {
  const values = items.filter(
    (item) => (key === undefined ? item : selectKey(item, key)) !== undefined
  );
  if (values.length === 0) return undefined;
  return values.reduce((best, item) =>
    compareValues(
      key === undefined ? item : selectKey(item, key),
      key === undefined ? best : selectKey(best, key)
    ) > 0
      ? item
      : best
  );
}

export function median<T>(items: T[], key?: KeySelector<T>): number | null {
  const values = numbers(items, key).sort((a, b) => a - b);
  if (values.length === 0) return null;
  const middle = Math.floor(values.length / 2);
  if (values.length % 2 === 1) return values[middle]!;
  return ((values[middle - 1] ?? 0) + (values[middle] ?? 0)) / 2;
}

export function mode<T>(items: T[], key?: KeySelector<T>): unknown[] {
  const counts = new Map<unknown, number>();
  for (const item of items) {
    const value = key === undefined ? item : selectKey(item, key);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  let highest = 0;
  for (const count of counts.values()) highest = Math.max(highest, count);
  return [...counts]
    .filter(([, count]) => count === highest)
    .map(([value]) => value);
}

/** Laravel `countBy`: counts by value or by callback result, as a Map. */
export function countBy<T>(
  items: T[],
  key?: KeySelector<T>
): Map<unknown, number> {
  const counts = new Map<unknown, number>();
  for (const item of items) {
    const value = key === undefined ? item : selectKey(item, key);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}
