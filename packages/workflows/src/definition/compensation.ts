// Compensation helper (ADR-AS-22): register undo work as a handler progresses
// and drain it in reverse order when the handler fails. Scopes are async-local
// so concurrent runs in one process never share a compensation stack.

import { AsyncLocalStorage } from "node:async_hooks";

import { ValidationError } from "@kwivajs/core";

import type { OwStep, RetryPolicy } from "../engine";

/** A compensation body; it runs inside a durable `compensate:<index>` step. */
export type CompensationStepFn = () => unknown | Promise<unknown>;

export interface CompensationOptions {
  /** Per-step retry policy; defaults to the engine's step retry policy. */
  readonly retryPolicy?: Partial<RetryPolicy>;
}

/** Handle returned by `useCompensation` inside a workflow handler. */
export interface Compensation {
  add(compensation: CompensationStepFn, options?: CompensationOptions): void;
}

/** A compensation that failed while draining; inspect for manual recovery. */
export interface CompensationFailure {
  readonly index: number;
  readonly name: string;
  readonly error: unknown;
}

interface CompensationEntry {
  readonly index: number;
  readonly step: OwStep;
  readonly run: CompensationStepFn;
  readonly options: CompensationOptions;
}

interface CompensationScope {
  readonly entries: CompensationEntry[];
  nextIndex: number;
  draining: boolean;
}

const scopeStorage = new AsyncLocalStorage<CompensationScope>();

/**
 * Register compensations for the current workflow run. Must be called inside a
 * workflow handler; registered functions run in reverse order if the handler
 * throws, each as a durable step named `compensate:<registration index>`.
 */
export function useCompensation(step: OwStep): Compensation {
  const scope = scopeStorage.getStore();
  if (scope === undefined) {
    throw new ValidationError(
      "useCompensation: must be called inside a workflow handler"
    );
  }
  return {
    add(compensation, options = {}) {
      if (typeof compensation !== "function") {
        throw new ValidationError(
          "useCompensation: compensation must be a function"
        );
      }
      if (scope.draining) {
        throw new ValidationError(
          "useCompensation: cannot register a compensation while compensations are running"
        );
      }
      scope.entries.push({
        index: scope.nextIndex,
        step,
        run: compensation,
        options,
      });
      scope.nextIndex += 1;
    },
  };
}

/**
 * Workflow failure plus the compensations that also failed. The original
 * workflow error is `cause` and the first entry of `errors`; each failed
 * compensation is recorded in `compensationFailures` for manual intervention.
 */
export class CompensationError extends AggregateError {
  readonly workflowError: unknown;
  readonly compensationFailures: readonly CompensationFailure[];

  constructor(
    workflowError: unknown,
    failures: readonly CompensationFailure[]
  ) {
    const reason =
      workflowError instanceof Error
        ? workflowError.message
        : String(workflowError);
    super(
      [workflowError, ...failures.map((failure) => failure.error)],
      `Workflow failed (${reason}) and ${failures.length} compensation(s) failed`,
      { cause: workflowError }
    );
    this.name = "CompensationError";
    this.workflowError = workflowError;
    this.compensationFailures = failures;
  }
}

async function drainCompensations(
  scope: CompensationScope
): Promise<CompensationFailure[]> {
  scope.draining = true;
  const failures: CompensationFailure[] = [];
  while (scope.entries.length > 0) {
    const entry = scope.entries.pop();
    if (entry === undefined) break;
    const name = `compensate:${entry.index}`;
    try {
      await entry.step.run(
        {
          name,
          ...(entry.options.retryPolicy === undefined
            ? {}
            : { retryPolicy: entry.options.retryPolicy }),
        },
        entry.run
      );
    } catch (error) {
      failures.push({ index: entry.index, name, error });
    }
  }
  return failures;
}

/**
 * Run a workflow handler inside a compensation scope and drain it on failure.
 * Internal to the definition domain: `defineWorkflow` establishes the scope.
 */
export async function runWithCompensation<T>(
  handler: () => Promise<T> | T
): Promise<T> {
  const scope: CompensationScope = {
    entries: [],
    nextIndex: 0,
    draining: false,
  };
  return scopeStorage.run(scope, async () => {
    try {
      return await handler();
    } catch (error) {
      const failures = await drainCompensations(scope);
      if (failures.length > 0) throw new CompensationError(error, failures);
      throw error;
    }
  });
}
