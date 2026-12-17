// @kwivajs/core — errors domain: typed error taxonomy.
export {
  KwivaError,
  NotFoundError,
  ForbiddenError,
  UnauthorizedError,
  ConflictError,
  ValidationError,
  RateLimitedError,
  error,
} from "./errors";
export type { ErrorCode, KwivaErrorOptions } from "./errors";
export {
  ERROR_STATUS,
  codeForStatus,
  normalizeError,
  statusForCode,
  type ErrorBody,
  type NormalizedError,
} from "./http";
