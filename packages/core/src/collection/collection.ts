// @kwivajs/core — curated Collection entry point (ADR-0023). The core methods
// live in `base.ts`; this file adds the flow/control and shape methods so each
// file stays within the 400-line budget.

import { CollectionCore } from "./base";
import { collapse, dot, flip, pad, undot } from "./shape";

export class Collection<T = unknown> extends CollectionCore<T> {
  dot(): Record<string, unknown> {
    return dot(Object.fromEntries(this.entries()));
  }

  undot(): Record<string, unknown> {
    return undot((this.items[0] as Record<string, unknown> | undefined) ?? {});
  }

  collapse(): Collection<unknown> {
    return new Collection(collapse(this.items));
  }

  flip(): Record<string, string> {
    return flip(Object.fromEntries(this.entries()));
  }

  pad(size: number, value: T): Collection<T> {
    return new Collection(pad(this.items, size, value));
  }

  random(count = 1): T | T[] {
    const pool = this.items.slice();
    const picked: T[] = [];
    const total = Math.min(count, pool.length);
    for (let index = 0; index < total; index += 1) {
      const position = Math.floor(Math.random() * pool.length);
      picked.push(pool.splice(position, 1)[0]!);
    }
    return count === 1 ? picked[0]! : picked;
  }

  tap(callback: (items: T[]) => void): Collection<T> {
    callback(this.items);
    return this;
  }

  pipe<R>(callback: (items: T[]) => R): R {
    return callback(this.items);
  }

  pipeThrough(
    steps: Array<(items: T[]) => T[] | Collection<T>>
  ): Collection<T> {
    let current: T[] = this.items;
    for (const step of steps) {
      const result = step(current);
      current = result instanceof Collection ? result.items : result;
    }
    return new Collection(current);
  }

  when(
    condition: unknown,
    callback: (collection: Collection<T>) => unknown,
    otherwise?: (collection: Collection<T>) => unknown
  ): unknown {
    return condition ? callback(this) : otherwise?.(this);
  }

  unless(
    condition: unknown,
    callback: (collection: Collection<T>) => unknown,
    otherwise?: (collection: Collection<T>) => unknown
  ): unknown {
    return condition ? otherwise?.(this) : callback(this);
  }

  whenEmpty(
    callback: (collection: Collection<T>) => unknown,
    otherwise?: (collection: Collection<T>) => unknown
  ): unknown {
    return this.items.length === 0 ? callback(this) : otherwise?.(this);
  }

  whenNotEmpty(
    callback: (collection: Collection<T>) => unknown,
    otherwise?: (collection: Collection<T>) => unknown
  ): unknown {
    return this.items.length > 0 ? callback(this) : otherwise?.(this);
  }

  unlessEmpty(
    callback: (collection: Collection<T>) => unknown,
    otherwise?: (collection: Collection<T>) => unknown
  ): unknown {
    return this.whenNotEmpty(callback, otherwise);
  }

  unlessNotEmpty(
    callback: (collection: Collection<T>) => unknown,
    otherwise?: (collection: Collection<T>) => unknown
  ): unknown {
    return this.whenEmpty(callback, otherwise);
  }

  [Symbol.iterator](): Iterator<T> {
    return this.items[Symbol.iterator]();
  }
}

/** The `collect()` free helper — canonical entry point for the Collection. */
export function collect<U>(items: Map<unknown, U>): Collection<U>;
export function collect<U>(
  items?: Iterable<U> | Record<string, U> | null
): Collection<U>;
export function collect<U>(
  items?: Iterable<U> | Record<string, U> | Map<unknown, U> | null
): Collection<U> {
  return Collection.of(items);
}
