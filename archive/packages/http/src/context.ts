// The typed per-request context. A plain object built fresh per request (no
// classes) — see docs/framework/foundation/04-framework-http.md.

import type { QueryRecord } from "./parse-query.js"

/**
 * Mutable response state handlers can set during processing.
 *
 * Set `status` to override the default (200, or 201 for POST), and add
 * `headers` to attach response headers. Values are applied when the handler
 * result is shaped into a `Response`.
 *
 * @see RequestContext
 * @see createContext
 */
export interface ResponseState {
	/** Response status code. Defaults to `200` (201 for POST). */
	status: number
	/** Extra response headers to attach. */
	headers: Record<string, string>
}

/** Internal symbol used to smuggle the `waitUntil` queue from context to pipeline. */
export const WAIT_UNTIL = Symbol("kwiva.waitUntil")

/**
 * The typed per-request context passed to every route handler.
 *
 * A plain object built fresh per request (no classes). It exposes the parsed
 * request (path, params, query, body, headers, cookies), the correlation
 * `requestId`, and mutable `set`/`store`/`state` state for shaping the response.
 *
 * App-level `decorate` values and `resolve` results are attached directly to
 * the context (accessible as `ctx.<key>`), hence the open index signature.
 *
 * @typeParam TBody - The inferred type of `body`. Defaults to `unknown`;
 * generated model routes and typed handlers narrow this via schemas.
 *
 * @example
 * ```ts
 * const list = c.get('/', async (ctx) => {
 *   const page = ctx.query.page
 *   ctx.set.status = 200
 *   return Post.query().page(page)
 * })
 * ```
 *
 * @see createContext
 * @see ResponseState
 */
export interface RequestContext<TBody = unknown> {
	/** The original web-standard `Request`. */
	readonly request: Request
	/** The request HTTP method (e.g. "GET", "POST"). */
	readonly method: string
	/** The matched URL path (without query string). */
	readonly path: string
	/** URL path parameters captured by `:param` route segments. */
	readonly params: Record<string, string>
	/** Parsed query-string record. */
	readonly query: QueryRecord
	/** The parsed request body (JSON); `undefined` for GET/DELETE or empty bodies. */
	readonly body: TBody
	/** Lowercased request headers as a plain record. */
	readonly headers: Record<string, string>
	/** Parsed cookies from the `Cookie` header. */
	readonly cookies: Record<string, string>
	/** Mutable response state (status + headers). */
	readonly set: ResponseState
	/** Arbitrary per-request store shared by middleware/handlers. */
	readonly store: Record<string, unknown>
	/** Typed app-wide state seeded by `defineApp({ state })`. */
	readonly state: Record<string, unknown>
	/** Resolved session (populated by `resolve`/auth in B018). */
	readonly session?: unknown
	/** Resolved tenant (populated by `resolve`/tenancy in B019). */
	readonly tenant?: unknown
	/** The correlation request id for this request. */
	readonly requestId: string
	/** Schedule work to run after the response is produced (edge-safe). */
	waitUntil(promise: Promise<unknown>): void
	/** Decorated singletons and resolved values, attached by the app kernel. */
	readonly [decorated: string]: unknown
}

/**
 * Input used to construct a `RequestContext`.
 *
 * Not exported for direct use; see `createContext`.
 *
 * @see createContext
 * @see RequestContext
 */
export interface ContextInit<TBody = unknown> {
	request: Request
	path: string
	params: Record<string, string>
	query: QueryRecord
	body?: TBody
	headers: Record<string, string>
	cookies: Record<string, string>
	requestId: string
	/** Per-request store seed. */
	store?: Record<string, unknown>
	/** App-wide state seed. */
	state?: Record<string, unknown>
	/** Values attached directly to the context (decorate + resolve). */
	extras?: Record<string, unknown>
}

/**
 * Build a fresh `RequestContext` for a request.
 *
 * Called once per request by the compose pipeline. The returned context owns
 * a fresh `set` (status `200`), `store`, and `state`, so no state leaks across
 * requests. `waitUntil` promises are collected on a hidden symbol and drained
 * by the pipeline after the response is produced.
 *
 * @param init - The parsed request inputs.
 * @returns A new `RequestContext`.
 *
 * @see RequestContext
 */
export function createContext<TBody = unknown>(init: ContextInit<TBody>): RequestContext<TBody> {
	const pending: Promise<unknown>[] = []
	const ctx: Record<string | symbol, unknown> = {
		request: init.request,
		method: init.request.method,
		path: init.path,
		params: init.params,
		query: init.query,
		body: (init.body ?? undefined) as TBody,
		headers: init.headers,
		cookies: init.cookies,
		set: { status: 200, headers: {} },
		store: { ...(init.store ?? {}) },
		state: { ...(init.state ?? {}) },
		requestId: init.requestId,
		waitUntil: (promise: Promise<unknown>) => {
			pending.push(promise)
		},
		[WAIT_UNTIL]: pending,
	}
	if (init.extras !== undefined) {
		for (const [key, value] of Object.entries(init.extras)) {
			if (key in ctx) continue
			ctx[key] = value
		}
	}
	return ctx as unknown as RequestContext<TBody>
}

/** Return the pending `waitUntil` promises collected on a context. */
export function waitUntilQueue(ctx: RequestContext): Promise<unknown>[] {
	const carrier = ctx as unknown as Record<symbol, unknown>
	return (carrier[WAIT_UNTIL] as Promise<unknown>[] | undefined) ?? []
}

/** Convert request headers into a plain lowercased record. */
export function headersToRecord(headers: Headers): Record<string, string> {
	const record: Record<string, string> = {}
	headers.forEach((value, key) => {
		record[key.toLowerCase()] = value
	})
	return record
}
