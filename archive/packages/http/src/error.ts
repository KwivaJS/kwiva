// The Kwiva error taxonomy and helpers. See docs/framework/server/04-error-handling.md.
// One taxonomy, JSON renderer (HTML rendering lands with SSR in B016).

import statuses from "statuses"

/**
 * The canonical Kwiva error taxonomy.
 *
 * A single set of error codes is used across the framework (controllers,
 * generated model routes, services). Each code maps to a default HTTP status
 * in `ERROR_STATUS`.
 *
 * @see ERROR_STATUS
 * @see error
 * @see HttpError
 */
export type ErrorCode =
	| "BAD_REQUEST"
	| "UNAUTHORIZED"
	| "FORBIDDEN"
	| "NOT_FOUND"
	| "METHOD_NOT_ALLOWED"
	| "NOT_ACCEPTABLE"
	| "UNSUPPORTED_MEDIA_TYPE"
	| "CONFLICT"
	| "VALIDATION"
	| "RATE_LIMITED"
	| "INTERNAL"

/**
 * The default HTTP status for each `ErrorCode`.
 *
 * @defaultValue
 * ```
 * BAD_REQUEST: 400, UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404,
 * CONFLICT: 409, VALIDATION: 422, RATE_LIMITED: 429, INTERNAL: 500
 * ```
 *
 * @see ErrorCode
 * @see statusForCode
 */
export const ERROR_STATUS: Record<ErrorCode, number> = {
	BAD_REQUEST: 400,
	UNAUTHORIZED: 401,
	FORBIDDEN: 403,
	NOT_FOUND: 404,
	METHOD_NOT_ALLOWED: 405,
	NOT_ACCEPTABLE: 406,
	UNSUPPORTED_MEDIA_TYPE: 415,
	CONFLICT: 409,
	VALIDATION: 422,
	RATE_LIMITED: 429,
	INTERNAL: 500,
}

/**
 * Resolve the HTTP status for a taxonomy code.
 *
 * @param code - The error code to look up.
 * @returns The HTTP status; `500` for any unknown code.
 *
 * @see ERROR_STATUS
 */
export function statusForCode(code: ErrorCode): number {
	return ERROR_STATUS[code] ?? 500
}

/**
 * A single validation issue attached to a `VALIDATION` error.
 *
 * @see ErrorBody
 * @see ValidationError
 */
export interface ErrorIssue {
	/** Path segments locating the offending value (keys and indices). */
	path: Array<string | number>
	/** Human-readable description of the failure. */
	message: string
}

/**
 * The structured error body carried inside an `ErrorResponse`.
 *
 * @see ErrorResponse
 * @see error
 */
export interface ErrorBody {
	/** The taxonomy code for this error. */
	code: ErrorCode
	/** Human-readable message (derived from the status text when omitted). */
	message?: string
	/** Validation issues (present for `VALIDATION` errors). */
	issues?: ErrorIssue[]
	/** Arbitrary additional metadata. */
	details?: unknown
	/** The request id this error belongs to, when available. */
	requestId?: string
}

/**
 * The canonical JSON error response shape rendered to clients.
 *
 * Exactly one object keyed by `error` — mirror of the success shape used by
 * `@kwiva/client`'s `ApiResponse` discriminant.
 *
 * @see ErrorBody
 * @see error
 */
export interface ErrorResponse {
	error: ErrorBody
}

/**
 * Options that customize error construction.
 *
 * @see error
 * @see HttpError
 */
export interface ErrorOptions {
	/** Human-readable message. Derived from the status text when omitted. */
	message?: string
	/** Validation issues (for `VALIDATION` errors). */
	issues?: ErrorIssue[]
	/** Arbitrary additional metadata. */
	details?: unknown
	/** The request id this error belongs to. */
	requestId?: string
	/** Override the HTTP status derived from the code (custom status mapping). */
	status?: number
}

/**
 * Build a JSON error payload.
 *
 * This is the preferred way to return an error from inside a handler — it
 * produces the canonical `{ error: { code, message, ... } }` shape without
 * throwing.
 *
 * @param code - The taxonomy code.
 * @param options - Message, issues, details, request id, or a status override.
 * @returns A structured `ErrorResponse`.
 *
 * @example
 * ```ts
 * if (post === null) {
 *   return error("NOT_FOUND", { requestId: ctx.requestId })
 * }
 * ```
 *
 * @see ErrorResponse
 * @see statusForCode
 */
export function error(code: ErrorCode, options: ErrorOptions = {}): ErrorResponse {
	const status = options.status ?? statusForCode(code)
	const body: ErrorBody = { code, message: options.message ?? statuses.message[status] ?? code }
	if (options.issues !== undefined) body.issues = options.issues
	if (options.details !== undefined) body.details = options.details
	if (options.requestId !== undefined) body.requestId = options.requestId
	return { error: body }
}

/**
 * Narrow `value` to an `ErrorResponse` when it structurally matches one.
 *
 * Used by the pipeline to detect handlers that return an error payload
 * instead of a plain value.
 *
 * @param value - The candidate value to test.
 * @returns `true` when `value` is an `ErrorResponse`.
 */
export function isErrorResponse(value: unknown): value is ErrorResponse {
	return (
		typeof value === "object" &&
		value !== null &&
		"error" in value &&
		typeof (value as { error: unknown }).error === "object"
	)
}

/**
 * Base class for typed exceptions thrown from services, models, or handlers.
 *
 * Throwing a `HttpError` subclass inside a handler causes `compose` to render
 * the corresponding JSON error response with the correct HTTP status.
 *
 * Subclasses provide a concise constructor per taxonomy code; they are also
 * recognized by `toErrorResponse` even when thrown from other packages.
 *
 * @see toErrorResponse
 * @see BadRequestError
 * @see NotFoundError
 */
export class HttpError extends Error {
	/** The taxonomy code. */
	readonly code: ErrorCode
	/** The HTTP status derived from the code (or overridden via options). */
	readonly status: number
	/** Validation issues, when this is a validation error. */
	readonly issues?: ErrorIssue[]
	/** Arbitrary additional metadata. */
	readonly details?: unknown

	/**
	 * Create a typed HTTP error.
	 *
	 * @param code - The taxonomy code.
	 * @param message - Optional human-readable message (defaults to the code).
	 * @param options - Issues, details, or a status override.
	 */
	constructor(code: ErrorCode, message?: string, options: ErrorOptions = {}) {
		super(message ?? code)
		this.name = new.target.name
		this.code = code
		this.status = options.status ?? statusForCode(code)
		if (options.issues !== undefined) this.issues = options.issues
		if (options.details !== undefined) this.details = options.details
	}

	/**
	 * Render this error as an `ErrorResponse`.
	 *
	 * @param requestId - Optional request id to attach to the response.
	 * @returns The structured error response.
	 */
	toResponse(requestId?: string): ErrorResponse {
		const options: ErrorOptions = {}
		if (this.message !== this.code) options.message = this.message
		if (this.issues !== undefined) options.issues = this.issues
		if (this.details !== undefined) options.details = this.details
		if (requestId !== undefined) options.requestId = requestId
		return error(this.code, options)
	}
}

/**
 * Thrown for malformed client input (400).
 *
 * @see HttpError
 */
export class BadRequestError extends HttpError {
	constructor(message?: string, options: ErrorOptions = {}) {
		super("BAD_REQUEST", message, options)
	}
}

/**
 * Thrown when authentication is missing or invalid (401).
 *
 * @see HttpError
 */
export class UnauthorizedError extends HttpError {
	constructor(message?: string, options: ErrorOptions = {}) {
		super("UNAUTHORIZED", message, options)
	}
}

/**
 * Thrown when the authenticated principal lacks permission (403).
 *
 * @see HttpError
 */
export class ForbiddenError extends HttpError {
	constructor(message?: string, options: ErrorOptions = {}) {
		super("FORBIDDEN", message, options)
	}
}

/**
 * Thrown when a resource does not exist (404).
 *
 * The convenience constructor builds a human-readable message from an
 * optional resource name and id:
 *
 * - `new NotFoundError()` → "not found"
 * - `new NotFoundError('post')` → "post not found"
 * - `new NotFoundError('post', '42')` → "post 42 not found"
 *
 * @see HttpError
 */
export class NotFoundError extends HttpError {
	constructor(resource?: string, id?: unknown) {
		const message = resource === undefined ? "not found" : id === undefined ? `${resource} not found` : `${resource} ${String(id)} not found`
		super("NOT_FOUND", message)
	}
}

/**
 * Thrown when a state conflict prevents the operation (409).
 *
 * @see HttpError
 */
export class ConflictError extends HttpError {
	constructor(message?: string, options: ErrorOptions = {}) {
		super("CONFLICT", message, options)
	}
}

/**
 * Thrown when request data fails validation (422), carrying the issues.
 *
 * @param issues - The validation issues to report to the client.
 * @param message - Optional human-readable summary. Defaults to
 * `"validation failed"`.
 *
 * @see HttpError
 * @see ErrorIssue
 */
export class ValidationError extends HttpError {
	constructor(issues: ErrorIssue[], message = "validation failed") {
		super("VALIDATION", message, { issues })
	}
}

/**
 * Thrown when a rate limit is exceeded (429).
 *
 * @see HttpError
 */
export class RateLimitedError extends HttpError {
	constructor(message?: string) {
		super("RATE_LIMITED", message)
	}
}

/**
 * Thrown for unexpected internal failures (500).
 *
 * Prefer wrapping unknown errors with this type so the response exposes a
 * stable `INTERNAL` code instead of leaking implementation details.
 *
 * @see HttpError
 * @see toErrorResponse
 */
export class InternalError extends HttpError {
	constructor(message?: string) {
		super("INTERNAL", message)
	}
}

/**
 * Map any thrown value to a JSON error response.
 *
 * The translation rules are:
 *
 * 1. `HttpError` instances → their own `toResponse()`.
 * 2. Structural matches (`{ code }` where `code` is in `ERROR_STATUS`) — used
 *    for errors thrown by other packages (e.g. `ModelNotFoundError`).
 * 3. Anything else → `INTERNAL`. When `exposeInternals` is `true` (dev mode),
 *    the thrown `Error.message` is surfaced; otherwise no details are exposed.
 *
 * @param thrown - Any value that was thrown.
 * @param requestId - Optional request id to attach.
 * @param options - `exposeInternals` controls whether unknown `Error.message`
 * values are exposed (safe only in development).
 * @returns A structured error response.
 *
 * @see HttpError
 * @see error
 */
export function toErrorResponse(thrown: unknown, requestId?: string, options: { exposeInternals?: boolean } = {}): ErrorResponse {
	if (thrown instanceof HttpError) return thrown.toResponse(requestId)
	// Structural match for errors from other packages (e.g. ModelNotFoundError).
	if (typeof thrown === "object" && thrown !== null && "code" in thrown) {
		const code = (thrown as { code: unknown }).code
		if (typeof code === "string" && code in ERROR_STATUS) {
			const message = thrown instanceof Error ? thrown.message : undefined
			const opts: ErrorOptions = {}
			if (message !== undefined) opts.message = message
			if (requestId !== undefined) opts.requestId = requestId
			return error(code as ErrorCode, opts)
		}
	}
	const opts: ErrorOptions = {}
	if (requestId !== undefined) opts.requestId = requestId
	if (options.exposeInternals && thrown instanceof Error) opts.message = thrown.message
	return error("INTERNAL", opts)
}
