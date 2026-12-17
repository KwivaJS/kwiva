// Browser-safe AsyncLocalStorage.
//
// Server code relies on node:async_hooks for request/task scoping. Client
// bundles target the browser, where Node built-ins are stubbed out, so
// `new AsyncLocalStorage()` at module scope would crash hydration before any
// page renders. There is no concurrent server request to isolate on the
// client, so a synchronous stand-in is behaviorally correct there; on the
// server the real implementation is used.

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

/**
 * Create an async-local storage, falling back to a synchronous stand-in when
 * the Node built-in is unavailable (browser bundles).
 */
export function createAsyncLocalStorage<T>(): AsyncLocalStorage<T> {
  return new Implementation<T>();
}
