// dispatchChain — sequential job orchestration (M6, batch 6.1).
//
// Runs entries sequentially, each with its own retry policy, short-circuiting
// on the first failure (calls `catch`, returns `{ ok: false }` — never throws
// for job failure).

import type { Logger } from "@kwivajs/core";

import { executeWithRetry } from "../../worker/run-attempt";
import type { RetryRunOptions } from "../../worker/run-attempt";
import type { AnyJob } from "../definition";

/** One step of a chain. */
export interface ChainEntry {
  readonly job: AnyJob;
  readonly input: unknown;
}

export interface ChainOptions {
  readonly queue?: string;
  readonly logger?: Logger;
  readonly sleeper?: RetryRunOptions["sleeper"];
  readonly random?: RetryRunOptions["random"];
  /** Called with the failure, entry, and index on short-circuit. */
  readonly catch?: (
    error: unknown,
    entry: ChainEntry,
    index: number
  ) => void | Promise<void>;
}

/** Chain outcome (chains never throw for job failure — inspect `ok`). */
export interface ChainResult {
  readonly ok: boolean;
  /** Results of completed steps (in order, up to the failure). */
  readonly results: unknown[];
  readonly failedIndex?: number;
  readonly error?: unknown;
}

/**
 * Run entries sequentially, each with its own retry policy.
 * Short-circuits on the first failure: calls `catch`, returns `{ ok: false }`.
 */
export async function dispatchChain(
  entries: ReadonlyArray<ChainEntry>,
  opts: ChainOptions = {}
): Promise<ChainResult> {
  const results: unknown[] = [];
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index] as ChainEntry;
    const outcome = await executeWithRetry(entry.job, entry.input, {
      sleeper: opts.sleeper,
      random: opts.random,
      logger: opts.logger,
      queue: opts.queue,
    });
    if (!outcome.ok) {
      await opts.catch?.(outcome.error, entry, index);
      return {
        ok: false,
        results,
        failedIndex: index,
        error: outcome.error,
      };
    }
    results.push(outcome.value);
  }
  return { ok: true, results };
}
