// fakeQueue — the Laravel `Bus::fake()` equivalent (M6, batch 6.1).
//
// Swaps `dispatch` with a recorder so app tests can assert what was queued
// without running a worker. Identity is the job OBJECT reference.
// Faked dispatch still validates input (fidelity), but never enqueues.
// Restore with `restore()` (or it stays faked — always restore in
// `afterEach`). Chains/batches execute inline rather than via `dispatch`,
// so assert those with handler spies instead.

import { resetDispatcher, setDispatcher } from "../job/dispatch";
import type { DispatchOptions } from "../job/dispatch";
import type { AnyJob } from "../job/definition";
import { validateJobInput } from "../job/validation";

/** One recorded dispatch. */
export interface DispatchedEntry {
  readonly job: AnyJob;
  readonly input: unknown;
  readonly options: DispatchOptions | undefined;
}

/** The queue fake (assertion API mirrors Laravel's `Bus` fake). */
export interface QueueFake {
  /** Recorded dispatches in order. */
  readonly dispatched: ReadonlyArray<DispatchedEntry>;
  /** Assert `job` was dispatched (optionally matching input). */
  assertDispatched(job: AnyJob, predicate?: (input: unknown) => boolean): void;
  /** Assert `job` was never dispatched. */
  assertNotDispatched(job: AnyJob): void;
  /** Assert nothing was dispatched at all. */
  assertNothingDispatched(): void;
  /** Assert exactly `n` dispatches happened. */
  assertDispatchedCount(n: number): void;
  /** Restore real dispatch. */
  restore(): void;
}

/** Replace `dispatch` with a recorder. Usable directly from app test code. */
export function fakeQueue(): QueueFake {
  const entries: DispatchedEntry[] = [];
  let restored = false;

  setDispatcher(async (job, input, opts) => {
    const validated = await validateJobInput(job, input);
    entries.push({ job, input: validated, options: opts });
    return `fake-${String(entries.length)}`;
  });

  const restore = (): void => {
    if (!restored) {
      restored = true;
      resetDispatcher();
    }
  };

  const matching = (
    job: AnyJob,
    predicate?: (input: unknown) => boolean
  ): DispatchedEntry[] =>
    entries.filter(
      (entry) =>
        entry.job === job && (predicate === undefined || predicate(entry.input))
    );

  return {
    get dispatched(): ReadonlyArray<DispatchedEntry> {
      return [...entries];
    },
    assertDispatched(
      job: AnyJob,
      predicate?: (input: unknown) => boolean
    ): void {
      if (matching(job, predicate).length === 0) {
        throw new Error("expected job to have been dispatched, but it was not");
      }
    },
    assertNotDispatched(job: AnyJob): void {
      if (matching(job).length > 0) {
        throw new Error("expected job not to have been dispatched, but it was");
      }
    },
    assertNothingDispatched(): void {
      if (entries.length > 0) {
        throw new Error(
          `expected nothing to have been dispatched, but saw ${String(entries.length)}`
        );
      }
    },
    assertDispatchedCount(n: number): void {
      if (entries.length !== n) {
        throw new Error(
          `expected ${String(n)} dispatches, but saw ${String(entries.length)}`
        );
      }
    },
    restore,
  };
}
