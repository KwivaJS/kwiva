// Typed error taxonomy (11-server.md#the-taxonomy, 11-server.md#error-handling).
// Every framework error is a `KwivaError` with a stable `code`; HTTP mapping
// happens in `@kwivajs/http` (M3).

export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "VALIDATION"
  | "RATE_LIMITED"
  | "STORAGE_NOT_FOUND"
  | "STORAGE_CONFLICT"
  | "STORAGE_INVALID"
  | "STORAGE_UNAVAILABLE"
  | "STORAGE_TENANT_REQUIRED"
  | "SEARCH_NOT_CONFIGURED"
  | "MIGRATION"
  | "CAPABILITY"
  | "INTERNAL";

export interface KwivaErrorOptions {
  requestId?: string;
  fields?: Record<string, unknown>;
  cause?: unknown;
}

export class KwivaError extends Error {
  readonly code: ErrorCode;
  readonly requestId?: string;
  readonly fields?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    options: KwivaErrorOptions = {}
  ) {
    super(message);
    this.name = "KwivaError";
    this.code = code;
    this.requestId = options.requestId;
    this.fields = options.fields;
    if (options.cause !== undefined) this.cause = options.cause;
  }
}

export class NotFoundError extends KwivaError {
  constructor(message = "Not found", options: KwivaErrorOptions = {}) {
    super("NOT_FOUND", message, options);
    this.name = "NotFoundError";
  }
}

export class ForbiddenError extends KwivaError {
  constructor(message = "Forbidden", options: KwivaErrorOptions = {}) {
    super("FORBIDDEN", message, options);
    this.name = "ForbiddenError";
  }
}

export class UnauthorizedError extends KwivaError {
  constructor(message = "Unauthorized", options: KwivaErrorOptions = {}) {
    super("UNAUTHORIZED", message, options);
    this.name = "UnauthorizedError";
  }
}

export class ConflictError extends KwivaError {
  constructor(message = "Conflict", options: KwivaErrorOptions = {}) {
    super("CONFLICT", message, options);
    this.name = "ConflictError";
  }
}

export class ValidationError extends KwivaError {
  constructor(message = "Validation failed", options: KwivaErrorOptions = {}) {
    super("VALIDATION", message, options);
    this.name = "ValidationError";
  }
}

export class RateLimitedError extends KwivaError {
  constructor(message = "Rate limited", options: KwivaErrorOptions = {}) {
    super("RATE_LIMITED", message, options);
    this.name = "RateLimitedError";
  }
}

/** Construct a `KwivaError` from a code, message, and optional data. */
export function error(
  code: ErrorCode,
  message: string,
  data: KwivaErrorOptions = {}
): KwivaError {
  return new KwivaError(code, message, data);
}
