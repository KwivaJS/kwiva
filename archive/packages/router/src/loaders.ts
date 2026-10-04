// Loaders, deferred data (`stream`), beforeLoad guards, redirect/notFound.
// See docs/framework/frontend/01-routing.md and frontend/02-ssr.md.

import type { RouterLocation } from "./types.js"

/**
 * The context passed to loaders, beforeLoad guards, and components.
 *
 * The framework injects `session`, `client`, and router coordinates.
 */
export interface RouterContext {
	/** The matched pathname. */
	pathname: string
	/** Captured path params. */
	params: Record<string, string>
	/** Validated search params. */
	search: unknown
	/** The full location. */
	location: RouterLocation
	/** The resolved session, when auth is wired. */
	session?: unknown
	/** The typed API client, when wired. */
	client?: unknown
	/** Abort signal for the in-flight navigation. */
	signal?: AbortSignal
	/** Additional values merged from the router context. */
	[key: string]: unknown
}

/** A beforeLoad guard may return nothing, or throw redirect/notFound. */
export type BeforeLoadHook = (ctx: RouterContext) => void | Promise<void>

/** A loader returns data (possibly containing deferreds). */
export type LoaderFn<T = unknown> = (ctx: RouterContext) => T | Promise<T>

/**
 * A deferred value produced by `stream(promise)`.
 *
 * Deferreds render immediately (usually under a Suspense boundary) and arrive
 * later, both during SSR streaming and on the client.
 *
 * @see stream
 */
export interface Deferred<T> {
	readonly __deferred: true
	readonly promise: Promise<T>
}

/**
 * Wrap a promise as deferred data.
 *
 * @param promise - The value to defer.
 * @returns A `Deferred<T>`.
 */
export function stream<T>(promise: Promise<T> | T): Deferred<T> {
	return { __deferred: true, promise: Promise.resolve(promise) }
}

/** Narrow a value to a `Deferred`. */
export function isDeferred(value: unknown): value is Deferred<unknown> {
	return typeof value === "object" && value !== null && (value as { __deferred?: unknown }).__deferred === true
}

/**
 * A type with every `Deferred` replaced by its resolved value.
 *
 * @see resolveData
 */
export type Resolved<T> = T extends Deferred<infer U>
	? U
	: T extends readonly (infer U)[]
		? Resolved<U>[]
		: T extends object
			? { [K in keyof T]: Resolved<T[K]> }
			: T

/**
 * Resolve a loader result, awaiting nested deferreds.
 *
 * @param data - The loader result.
 * @returns The resolved data (deferreds replaced with their values).
 */
export async function resolveData<T>(data: T): Promise<Resolved<T>> {
	if (isDeferred(data)) return (await data.promise) as Resolved<T>
	if (Array.isArray(data)) {
		return (await Promise.all(data.map((item) => resolveData(item)))) as Resolved<T>
	}
	if (data !== null && typeof data === "object") {
		const entries = await Promise.all(
			Object.entries(data as Record<string, unknown>).map(async ([key, value]) => [key, await resolveData(value)] as const),
		)
		return Object.fromEntries(entries) as Resolved<T>
	}
	return data as Resolved<T>
}

/** Options for `redirect`. */
export interface RedirectOptions {
	/** Target path. */
	to: string
	/** HTTP status (default `302`). */
	status?: number
	/** Use `replace` instead of `push`. */
	replace?: boolean
}

/**
 * A control-flow signal thrown by `beforeLoad`/loaders to redirect.
 *
 * @see redirect
 */
export class RedirectSignal extends Error {
	readonly to: string
	readonly status: number
	readonly replace: boolean
	constructor(options: RedirectOptions) {
		super(`redirect to ${options.to}`)
		this.name = "RedirectSignal"
		this.to = options.to
		this.status = options.status ?? 302
		this.replace = options.replace ?? false
	}
}

/** Create a redirect signal to throw from a guard or loader. */
export function redirect(options: RedirectOptions): RedirectSignal {
	return new RedirectSignal(options)
}

/**
 * A control-flow signal thrown to render the `notFoundComponent`.
 *
 * @see notFound
 */
export class NotFoundSignal extends Error {
	readonly code = "NOT_FOUND"
	readonly status = 404
	constructor(public readonly data?: unknown) {
		super("not found")
		this.name = "NotFoundSignal"
	}
}

/** Create a not-found signal to throw from a guard or loader. */
export function notFound(data?: unknown): NotFoundSignal {
	return new NotFoundSignal(data)
}

/**
 * Run beforeLoad guards in order (they may throw redirect/notFound).
 *
 * @param hooks - The guards to run.
 * @param ctx - The router context.
 */
export async function runBeforeLoad(hooks: BeforeLoadHook[], ctx: RouterContext): Promise<void> {
	for (const hook of hooks) await hook(ctx)
}

/**
 * Run loaders in parallel and collect their results keyed by index.
 *
 * @param loaders - The loaders to run.
 * @param ctx - The router context.
 * @returns The loader results, in input order.
 */
export async function runLoaders(loaders: Array<LoaderFn>, ctx: RouterContext): Promise<unknown[]> {
	return Promise.all(loaders.map((loader) => loader(ctx)))
}
