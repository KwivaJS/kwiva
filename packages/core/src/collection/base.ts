// A curated, value-oriented Collection — the Laravel Enumerable methods that
// native JS arrays/objects cannot express. Native equivalents (map, filter,
// reduce, sort, slice, find, includes, join, push/pop/shift/splice, …) are
// deliberately absent. See ADR-0023 for the full implement/defer matrix.

import { avg, countBy, max, median, min, mode, sum } from "./aggregate";
import {
  chunk,
  groupBy,
  keyBy,
  partition,
  pluck,
  sliding,
  soleMatches,
  split,
  splitIn,
  nth,
} from "./structure";
import { diff, except, intersect, only, union, unique, where } from "./sets";
// Runtime cycle is safe: `Collection` is only constructed inside methods,
// after both modules have finished evaluating.
import { Collection } from "./collection";
import {
  isKeySelector,
  looseEqual,
  selectKey,
  type KeySelector,
} from "./types";

/** Original keys for object/Map-backed collections (used by dot/flip). */
const keysByItems = new WeakMap<unknown[], unknown[]>();

export class CollectionCore<T = unknown> {
  constructor(readonly items: T[] = []) {}

  protected entries(): Array<[unknown, T]> {
    const keys = keysByItems.get(this.items);
    return this.items.map((item, index) => [keys?.[index] ?? index, item]);
  }

  static of<U>(items: Map<unknown, U>): Collection<U>;
  static of<U>(
    items: Iterable<U> | Record<string, U> | null | undefined
  ): Collection<U>;
  static of<U>(
    items: Iterable<U> | Record<string, U> | Map<unknown, U> | null | undefined
  ): Collection<U>;
  static of<U>(
    items: Iterable<U> | Record<string, U> | Map<unknown, U> | null | undefined
  ): Collection<U> {
    if (items === null || items === undefined) return new Collection<U>([]);
    if (Array.isArray(items)) return new Collection<U>(items.slice());
    if (items instanceof Map) {
      const result = new Collection<U>([...items.values()]);
      keysByItems.set(result.items, [...items.keys()]);
      return result;
    }
    if (typeof (items as Iterable<U>)[Symbol.iterator] === "function") {
      return new Collection<U>([...(items as Iterable<U>)]);
    }
    const result = new Collection<U>(Object.values(items as Record<string, U>));
    keysByItems.set(result.items, Object.keys(items as Record<string, U>));
    return result;
  }

  static fromJson<U>(json: string): Collection<U> {
    return Collection.of<U>(JSON.parse(json) as U[]);
  }

  static times<U>(
    count: number,
    callback: (index: number) => U
  ): Collection<U> {
    const result: U[] = [];
    for (let index = 0; index < Math.max(0, count); index += 1) {
      result.push(callback(index));
    }
    return new Collection(result);
  }

  static range(start: number, end: number): Collection<number> {
    const step = start <= end ? 1 : -1;
    const result: number[] = [];
    for (
      let value = start;
      step > 0 ? value <= end : value >= end;
      value += step
    ) {
      result.push(value);
    }
    return new Collection(result);
  }

  get size(): number {
    return this.items.length;
  }

  all(): T[] {
    return this.items.slice();
  }

  toArray(): T[] {
    return this.all();
  }

  toJson(): string {
    return JSON.stringify(this.items);
  }

  first(): T | null {
    return this.items[0] ?? null;
  }

  firstWhere(
    key: KeySelector<T>,
    operatorOrValue: unknown,
    maybeValue?: unknown
  ): T | null {
    return where(this.items, key, operatorOrValue, maybeValue)[0] ?? null;
  }

  firstOrFail(): T {
    const found = this.first();
    if (found === null) throw new Error("Item not found");
    return found;
  }

  last(): T | null {
    return this.items[this.items.length - 1] ?? null;
  }

  /** Item after the given value (or first matching predicate), else null. */
  after(value: unknown, strict = false): T | null {
    const index = this.indexOf(value, strict);
    return index === null || index + 1 >= this.items.length
      ? null
      : this.items[index + 1]!;
  }

  /** Item before the given value (or first matching predicate), else null. */
  before(value: unknown, strict = false): T | null {
    const index = this.indexOf(value, strict);
    return index === null || index === 0 ? null : this.items[index - 1]!;
  }

  private indexOf(value: unknown, strict: boolean): number | null {
    const predicate = (item: T): boolean =>
      strict ? item === value : looseEqual(item, value);
    const found: (item: T, index: number) => boolean =
      typeof value === "function"
        ? (value as (item: T, index: number) => boolean)
        : (item) => predicate(item);
    const index = this.items.findIndex((item, position) =>
      found(item, position)
    );
    return index === -1 ? null : index;
  }

  sole(predicate?: (item: T) => boolean): T {
    const found = soleMatches(this.items, predicate);
    if (found === undefined) throw new Error("Item not found");
    return found;
  }

  hasSole(predicate?: (item: T) => boolean): boolean {
    const matches =
      predicate === undefined ? this.items : this.items.filter(predicate);
    return matches.length === 1;
  }

  hasMany(predicate?: (item: T) => boolean): boolean {
    const matches =
      predicate === undefined ? this.items : this.items.filter(predicate);
    return matches.length > 1;
  }

  where(
    key: KeySelector<T>,
    operatorOrValue: unknown,
    maybeValue?: unknown
  ): Collection<T> {
    return new Collection(where(this.items, key, operatorOrValue, maybeValue));
  }

  whereBetween(
    key: KeySelector<T>,
    range: readonly [unknown, unknown]
  ): Collection<T> {
    return new Collection(
      this.items.filter((item) => {
        const actual = selectKey(item, key) as number;
        return actual >= (range[0] as number) && actual <= (range[1] as number);
      })
    );
  }

  whereIn(key: KeySelector<T>, values: readonly unknown[]): Collection<T> {
    return new Collection(
      this.items.filter((item) =>
        values.some((value) => looseEqual(selectKey(item, key), value))
      )
    );
  }

  whereNotIn(key: KeySelector<T>, values: readonly unknown[]): Collection<T> {
    return new Collection(
      this.items.filter(
        (item) =>
          !values.some((value) => looseEqual(selectKey(item, key), value))
      )
    );
  }

  whereNull(key: KeySelector<T>): Collection<T> {
    return new Collection(
      this.items.filter((item) => selectKey(item, key) === null)
    );
  }

  whereNotNull(key: KeySelector<T>): Collection<T> {
    return new Collection(
      this.items.filter((item) => selectKey(item, key) !== null)
    );
  }

  whereInstanceOf(
    constructor: new (...args: never[]) => unknown
  ): Collection<T> {
    return new Collection(
      this.items.filter((item) => item instanceof constructor)
    );
  }

  takeWhile(predicate: (item: T, index: number) => boolean): Collection<T> {
    const result: T[] = [];
    for (let index = 0; index < this.items.length; index += 1) {
      const item = this.items[index]!;
      if (!predicate(item, index)) break;
      result.push(item);
    }
    return new Collection(result);
  }

  skipWhile(predicate: (item: T, index: number) => boolean): Collection<T> {
    let skipping = true;
    return new Collection(
      this.items.filter((item, index) => {
        if (skipping && predicate(item, index)) return false;
        skipping = false;
        return true;
      })
    );
  }

  takeUntil(predicate: (item: T, index: number) => boolean): Collection<T> {
    const result: T[] = [];
    for (let index = 0; index < this.items.length; index += 1) {
      const item = this.items[index]!;
      if (predicate(item, index)) break;
      result.push(item);
    }
    return new Collection(result);
  }

  skipUntil(predicate: (item: T, index: number) => boolean): Collection<T> {
    let skipping = true;
    return new Collection(
      this.items.filter((item, index) => {
        if (skipping && !predicate(item, index)) return false;
        skipping = false;
        return true;
      })
    );
  }

  groupBy(key: KeySelector<T>): Map<unknown, T[]> {
    return groupBy(this.items, key);
  }

  keyBy(key: KeySelector<T>): Map<unknown, T> {
    return keyBy(this.items, key);
  }

  pluck(
    key: KeySelector<T>,
    keyByPath?: KeySelector<T>
  ): Map<unknown, unknown> {
    return pluck(this.items, key, keyByPath);
  }

  countBy(key?: KeySelector<T>): Map<unknown, number> {
    return countBy(this.items, key);
  }

  partition(predicate: (item: T, index: number) => boolean): [T[], T[]] {
    return partition(this.items, predicate);
  }

  chunk(size: number): Collection<T>[] {
    return chunk(this.items, size).map((group) => new Collection(group));
  }

  split(groups: number): Collection<T>[] {
    return split(this.items, groups).map((group) => new Collection(group));
  }

  splitIn(groups: number): Collection<T>[] {
    return splitIn(this.items, groups).map((group) => new Collection(group));
  }

  sliding(size: number, step = 1): Collection<T>[] {
    return sliding(this.items, size, step).map(
      (group) => new Collection(group)
    );
  }

  nth(step: number, offset = 0): Collection<T> {
    return new Collection(nth(this.items, step, offset));
  }

  sum(key?: KeySelector<T>): number {
    return sum(this.items, key);
  }

  avg(key?: KeySelector<T>): number | null {
    return avg(this.items, key);
  }

  min(key?: KeySelector<T>): T | undefined {
    return min(this.items, key) as T | undefined;
  }

  max(key?: KeySelector<T>): T | undefined {
    return max(this.items, key) as T | undefined;
  }

  median(key?: KeySelector<T>): number | null {
    return median(this.items, key);
  }

  mode(key?: KeySelector<T>): unknown[] {
    return mode(this.items, key);
  }

  unique(key?: KeySelector<T>): Collection<T> {
    return new Collection(unique(this.items, key));
  }

  diff(other: readonly unknown[], key?: KeySelector<T>): Collection<T> {
    return new Collection(diff(this.items, other, key));
  }

  intersect(other: readonly unknown[], key?: KeySelector<T>): Collection<T> {
    return new Collection(intersect(this.items, other, key));
  }

  union(other: readonly T[], key: KeySelector<T>): Collection<T> {
    return new Collection(union(this.items, other, key));
  }

  merge(other: readonly T[]): Collection<T> {
    return new Collection([...this.items, ...other]);
  }

  only(keys: readonly unknown[], key: KeySelector<T>): Collection<T> {
    return new Collection(only(this.items, keys, key));
  }

  except(keys: readonly unknown[], key: KeySelector<T>): Collection<T> {
    return new Collection(except(this.items, keys, key));
  }

  sortBy(key: KeySelector<T>, descending = false): Collection<T> {
    const selector = isKeySelector<T>(key)
      ? key
      : (item: T) => selectKey(item, key);
    const sorted = this.items.slice().sort((a, b) => {
      const av = selector(a) as number | string;
      const bv = selector(b) as number | string;
      const result = av < bv ? -1 : av > bv ? 1 : 0;
      return descending ? -result : result;
    });
    return new Collection(sorted);
  }

  sortByDesc(key: KeySelector<T>): Collection<T> {
    return this.sortBy(key, true);
  }
}
