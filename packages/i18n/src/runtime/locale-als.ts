// Ambient locale scope.
//
// `runWithLocale` keeps concurrent requests isolated: the locale is visible
// to the synchronous call and every async continuation created inside it.
// The synchronous fallback keeps browser bundles working where
// `node:async_hooks` is stubbed out, mirroring @kwivajs/core's ALS helpers.

import { AsyncLocalStorage } from "node:async_hooks";

class SynchronousLocalStorage<T> {
  private store: T | undefined;

  getStore(): T | undefined {
    return this.store;
  }

  run<R>(store: T, callback: (...args: unknown[]) => R, ...args: unknown[]): R {
    const previous = this.store;
    this.store = store;
    try {
      return callback(...args);
    } finally {
      this.store = previous;
    }
  }

  enterWith(store: T): void {
    this.store = store;
  }

  exit<R>(callback: (...args: unknown[]) => R, ...args: unknown[]): R {
    const previous = this.store;
    this.store = undefined;
    try {
      return callback(...args);
    } finally {
      this.store = previous;
    }
  }
}

const Implementation =
  AsyncLocalStorage ??
  (SynchronousLocalStorage as unknown as typeof AsyncLocalStorage);
const storage = new Implementation<string>();

/** Run `fn` with `locale` as the ambient locale (sync or async). */
export function runWithLocale<T>(locale: string, fn: () => T): T {
  return storage.run(locale, fn);
}

/** The ambient locale, or undefined outside a `runWithLocale` scope. */
export function ambientLocale(): string | undefined {
  return storage.getStore();
}
