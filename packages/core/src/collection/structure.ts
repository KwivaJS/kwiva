// Structural reshaping for Collection: grouping, keying, chunking, windows.

import { selectKey, type KeySelector } from "./types";

/** Laravel `groupBy`: Map of key to arrays, with dot/key selectors. */
export function groupBy<T>(items: T[], key: KeySelector<T>): Map<unknown, T[]> {
  const groups = new Map<unknown, T[]>();
  for (const item of items) {
    const value = selectKey(item, key);
    const bucket = groups.get(value) ?? [];
    bucket.push(item);
    groups.set(value, bucket);
  }
  return groups;
}

/** Laravel `keyBy`: last duplicate wins. */
export function keyBy<T>(items: T[], key: KeySelector<T>): Map<unknown, T> {
  const map = new Map<unknown, T>();
  for (const item of items) map.set(selectKey(item, key), item);
  return map;
}

/** Laravel `pluck`: values at a dot path, optionally keyed by a second path. */
export function pluck<T>(
  items: T[],
  key: KeySelector<T>,
  keyByPath?: KeySelector<T>
): Map<unknown, unknown> {
  const result = new Map<unknown, unknown>();
  for (const item of items) {
    const value = selectKey(item, key);
    if (keyByPath === undefined) result.set(result.size, value);
    else result.set(selectKey(item, keyByPath), value);
  }
  return result;
}

/** Laravel `partition`: [passes, fails]. */
export function partition<T>(
  items: T[],
  predicate: (item: T, index: number) => boolean
): [T[], T[]] {
  const passes: T[] = [];
  const fails: T[] = [];
  items.forEach((item, index) => {
    (predicate(item, index) ? passes : fails).push(item);
  });
  return [passes, fails];
}

/** Laravel `chunk`: consecutive slices of `size`. */
export function chunk<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [items.slice()];
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

/** Laravel `split`: `groups` evenly-sized chunks. */
export function split<T>(items: T[], groups: number): T[][] {
  if (groups <= 1) return [items.slice()];
  const size = Math.ceil(items.length / groups);
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  while (result.length < groups) result.push([]);
  return result;
}

/** Laravel `splitIn`: non-final groups fill up, remainder lands last. */
export function splitIn<T>(items: T[], groups: number): T[][] {
  if (groups <= 1) return [items.slice()];
  const size = Math.max(1, Math.floor(items.length / groups));
  const result: T[][] = [];
  for (let index = 0; index < groups - 1; index += 1) {
    result.push(items.slice(index * size, (index + 1) * size));
  }
  result.push(items.slice((groups - 1) * size));
  return result;
}

/** Laravel `sliding(size, step)`: overlapping windows. */
export function sliding<T>(items: T[], size: number, step = 1): T[][] {
  if (size <= 0 || step <= 0) return [];
  const result: T[][] = [];
  for (let index = 0; index + size <= items.length; index += step) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

/** Laravel `nth(n, offset)`: every n-th item, starting at offset. */
export function nth<T>(items: T[], step: number, offset = 0): T[] {
  if (step <= 0) return [];
  const result: T[] = [];
  for (let index = offset; index < items.length; index += step) {
    const item = items[index];
    if (item !== undefined) result.push(item);
  }
  return result;
}

/** Laravel `countBy` source of truth for "sole" checks. */
export function soleMatches<T>(
  items: T[],
  predicate?: (item: T) => boolean
): T | undefined {
  const matches = predicate === undefined ? items : items.filter(predicate);
  return matches.length === 1 ? matches[0] : undefined;
}
