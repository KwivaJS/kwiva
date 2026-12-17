// Job input validation + the structural Standard Schema seam (M6).
//
// Input (when given) is a Standard Schema contract validated on dispatch
// AND before every execution attempt. The seam is structural (shape only)
// so no schema-library dependency is required (Rule 2).

import { ValidationError } from "@kwivajs/core";

import type { AnyJob, Job } from "./definition";

/** A single validation issue in Standard Schema shape. */
export interface StandardIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey>;
}

/** The Standard Schema result union. */
export type StandardResult<T> =
  { readonly value: T } | { readonly issues: ReadonlyArray<StandardIssue> };

/**
 * Minimal structural Standard Schema contract. Any schema library
 * implementing `~standard` (e.g. Valibot via `@kwivajs/http`'s `v`) satisfies
 * this interface without `@kwivajs/jobs` depending on it.
 *
 * `validate` returns `unknown` (the same seam `@kwivajs/http` uses): schema
 * libraries pin their own result unions, and a stricter signature here makes
 * real schemas unassignable (valibot's `StandardIssue.path` is wider than the
 * shape-only `StandardIssue` above). `validateJobInput` narrows the result.
 */
export interface StandardSchema<TInput = unknown, TOutput = TInput> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    validate(value: unknown): unknown;
  };
}

/**
 * Validate raw input against the job's schema. Returns the (possibly
 * coerced) output. Throws `ValidationError` on failure. Jobs without a
 * schema pass input through untouched.
 */
export async function validateJobInput<TInput>(
  job: Job<TInput>,
  raw: unknown
): Promise<TInput>;
export async function validateJobInput(
  job: AnyJob,
  raw: unknown
): Promise<unknown>;
export async function validateJobInput(
  job: AnyJob,
  raw: unknown
): Promise<unknown> {
  if (job.inputSchema === undefined) return raw;
  const result = (await job.inputSchema["~standard"].validate(raw)) as
    | { readonly value: unknown }
    | { readonly issues: ReadonlyArray<{ readonly message: string }> };
  if ("issues" in result) {
    const messages = result.issues.map((issue) => issue.message).join("; ");
    throw new ValidationError(
      `job input validation failed: ${messages || "invalid input"}`
    );
  }
  return result.value;
}
