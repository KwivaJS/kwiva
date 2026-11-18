// Laravel-shaped value and control-flow helpers (Foundation/helpers.php,
// Support/helpers.php). Plain functions: no globals, no defineX covenant.

import { KwivaError } from "../errors";
import { createLogger } from "../logger";

/**
 * Laravel's `blank`: null/undefined, false, empty strings and empty arrays.
 * Numbers (including 0), booleans and plain objects are never blank —
 * PHP's `blank(new stdClass)` is false, and JS mirrors that here.
 */
export function blank(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** Inverse of `blank`. */
export function filled(value: unknown): boolean {
  return !blank(value);
}

/** Return `value` itself, or the result of calling it with `args`. */
export function value<T, A extends unknown[]>(
  input: T | ((...args: A) => T),
  ...args: A
): T {
  return typeof input === "function"
    ? (input as (...args: A) => T)(...args)
    : input;
}

/**
 * Laravel's `with`: pass `input` through `callback` and return the result.
 * Named `withValue` because `with` is a reserved word in JS modules.
 */
export function withValue<T, R, A extends unknown[]>(
  input: T,
  callback: (value: T, ...args: A) => R,
  ...args: A
): R {
  return callback(input, ...args);
}

/** Call `callback` with `input` for side effects, then return `input`. */
export function tap<T>(
  input: T,
  callback: (value: T) => void | Promise<void>
): T {
  callback(input);
  return input;
}

/** Transform a non-null value; return `fallback` when it is null/undefined. */
export function transform<T, R>(
  input: T | null | undefined,
  callback: (value: T) => R,
  fallback: R | null = null
): R | null {
  return input === null || input === undefined ? fallback : callback(input);
}

/** Run `callback` when `condition` is truthy, otherwise `otherwise`. */
export function when<T, R>(
  condition: T,
  callback: (value: T) => R,
  otherwise?: (value: T) => R
): R | undefined {
  if (condition) return callback(condition);
  return otherwise?.(condition);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Retry an async callback up to `times` attempts with `sleep` between tries. */
export async function retry<T>(
  times: number,
  callback: (attempt: number) => T | Promise<T>,
  sleep = 0
): Promise<T> {
  const attempts = Math.max(1, Math.floor(times));
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await callback(attempt);
    } catch (error) {
      lastError = error;
      if (attempt < attempts && sleep > 0) await delay(sleep);
    }
  }
  throw lastError;
}

export type Throwable = Error | (new (...args: unknown[]) => Error) | string;

function toError(input: Throwable, args: unknown[]): Error {
  if (input instanceof Error) return input;
  if (typeof input === "string") return new KwivaError("INTERNAL", input);
  return new (input as new (...args: unknown[]) => Error)(...args);
}

/** Throw `error` when `condition` is truthy. */
export function throwIf(
  condition: unknown,
  error: Throwable,
  ...args: unknown[]
): void {
  if (condition) throw toError(error, args);
}

/** Throw `error` unless `condition` is truthy. */
export function throwUnless(
  condition: unknown,
  error: Throwable,
  ...args: unknown[]
): void {
  if (!condition) throw toError(error, args);
}

/** Run `callback`, returning `fallback` if it throws. */
export function rescue<T>(
  callback: () => T | Promise<T>,
  fallback: T | null = null,
  shouldReport = false
): T | null | Promise<T | null> {
  const report = (error: unknown): void => {
    if (!shouldReport) return;
    createLogger().error("rescue swallowed an error", {
      error: error instanceof Error ? error.message : String(error),
    });
  };
  try {
    const result = callback();
    if (result instanceof Promise) {
      return result.catch((error: unknown) => {
        report(error);
        return fallback;
      });
    }
    return result;
  } catch (error) {
    report(error);
    return fallback;
  }
}
