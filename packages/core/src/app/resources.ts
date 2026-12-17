// ResourceStack (Wave 1 kernel).
//
// Every acquired resource registers its disposer immediately. Disposal runs
// in reverse acquisition order, continues after a failing disposer, and
// aggregates failures into one AggregateError. Disposal is idempotent: a
// second `disposeAll()` is a no-op, even after a failed first run.

import { KwivaError } from "../errors/errors";

/** Dispose one acquired resource (sync or async). */
export type ResourceDisposer<R = unknown> = (
  resource: R
) => void | Promise<void>;

interface ResourceEntry {
  readonly resource: unknown;
  readonly dispose: ResourceDisposer;
}

export interface ResourceStack {
  /** True once `disposeAll()` has started. */
  readonly disposed: boolean;
  /** Number of registered disposers. */
  readonly size: number;
  /**
   * Register `resource` for disposal by `dispose` and return it unchanged.
   * Acquiring after disposal is an ownership bug and throws.
   */
  acquire<T>(resource: T, dispose?: ResourceDisposer<T>): T;
  /**
   * Dispose every registered resource in reverse order. Resolves after all
   * disposers ran; rejects with an AggregateError when any of them failed.
   */
  disposeAll(): Promise<void>;
}

/** Create an empty, instance-owned resource stack. */
export function createResourceStack(): ResourceStack {
  const entries: ResourceEntry[] = [];
  let disposed = false;

  return {
    get disposed(): boolean {
      return disposed;
    },
    get size(): number {
      return entries.length;
    },
    acquire<T>(resource: T, dispose?: ResourceDisposer<T>): T {
      if (disposed) {
        throw new KwivaError(
          "INTERNAL",
          "cannot acquire a resource on a disposed ResourceStack"
        );
      }
      if (dispose !== undefined) {
        entries.push({ resource, dispose: dispose as ResourceDisposer });
      }
      return resource;
    },
    async disposeAll(): Promise<void> {
      if (disposed) return;
      disposed = true;
      const errors: unknown[] = [];
      for (let index = entries.length - 1; index >= 0; index -= 1) {
        const entry = entries[index] as ResourceEntry;
        try {
          await entry.dispose(entry.resource);
        } catch (error: unknown) {
          errors.push(error);
        }
      }
      entries.length = 0;
      if (errors.length > 0) {
        throw new AggregateError(
          errors,
          `resource disposal failed for ${errors.length} resource(s)`
        );
      }
    },
  };
}
