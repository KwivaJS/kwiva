// Laravel's `abort` family, mapped to Kwiva's typed error taxonomy.
// `abortIf`/`abortUnless` are strict about their first argument being a boolean
// condition, as in Laravel 12+.

import { error, type ErrorCode } from "../errors";

const CODE_MAP: Record<number, ErrorCode> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  422: "VALIDATION",
  429: "RATE_LIMITED",
  500: "INTERNAL",
};

/** Throw a `KwivaError` for the given HTTP status code. */
export function abort(
  code: number,
  message = "",
  _headers: Record<string, string> = {}
): never {
  const mapped = CODE_MAP[code] ?? "BAD_REQUEST";
  const thrown = error(mapped, message || `HTTP ${code}`);
  throw thrown;
}

/** Abort when `condition` is true. */
export function abortIf(
  condition: boolean,
  code: number,
  message = "",
  headers: Record<string, string> = {}
): void {
  if (condition) abort(code, message, headers);
}

/** Abort when `condition` is false. */
export function abortUnless(
  condition: boolean,
  code: number,
  message = "",
  headers: Record<string, string> = {}
): void {
  if (!condition) abort(code, message, headers);
}
