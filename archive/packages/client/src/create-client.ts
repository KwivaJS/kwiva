// `createClient()` — a typed RPC client inferred from the app's models/routes.
// Eden-Treaty-style: no codegen, no build step. In-process by default (SSR-safe,
// no network hop); falls back to `fetch` when no handler is provided.
// See docs/framework/server/03-api-design.md.

import destr from "destr"

import type { ApiResponse, Client, ClientErrorBody, ListQuery, ModelRoutes, Paginated } from "./types.js"

/**
 * A web-standard request handler used as the in-process transport.
 *
 * The compiled `compose(app)` result satisfies this shape. When provided,
 * requests are dispatched directly to it (SSR-safe, no network hop);
 * otherwise the client falls back to the global `fetch`.
 *
 * @see createClient
 */
export type FetchHandler = (request: Request) => Promise<Response>

/**
 * Options for `createClient`.
 *
 * @typeParam TModels - The model map; keys become client namespaces.
 *
 * @see createClient
 */
export interface CreateClientOptions<TModels extends Record<string, unknown>> {
	/** Resource name → model. Keys become client namespaces (`client.posts`). */
	models: TModels
	/** In-process handler from `compose(app)`; when omitted, global `fetch` is used. */
	handler?: FetchHandler
	/** Base URL for URL construction; defaults to an in-process placeholder. */
	baseUrl?: string
	/** REST prefix; defaults to `/api`. */
	apiPrefix?: string
	/** Extra request headers, as a static record or a function evaluated per call. */
	headers?: Record<string, string> | (() => Record<string, string>)
}

function headerRecord(options: CreateClientOptions<Record<string, unknown>>): Record<string, string> {
	if (options.headers === undefined) return {}
	return typeof options.headers === "function" ? options.headers() : { ...options.headers }
}

function buildListUrl(base: string, name: string, query?: ListQuery): string {
	const url = new URL(`${base}/${name}`)
	if (query !== undefined) {
		if (query.page !== undefined) url.searchParams.set("page", String(query.page))
		if (query.limit !== undefined) url.searchParams.set("limit", String(query.limit))
		if (query.q !== undefined) url.searchParams.set("q", query.q)
		if (query.where !== undefined) url.searchParams.set("where", JSON.stringify(query.where))
		if (query.orderBy !== undefined) url.searchParams.set("orderBy", JSON.stringify(query.orderBy))
		if (query.with !== undefined) {
			url.searchParams.set("with", Array.isArray(query.with) ? query.with.join(",") : query.with)
		}
	}
	return url.toString()
}

async function call<T>(
	request: Request,
	options: CreateClientOptions<Record<string, unknown>>,
): Promise<ApiResponse<T>> {
	const response = options.handler !== undefined ? await options.handler(request) : await fetch(request)
	if (response.status === 204) return { data: null as T }
	const text = await response.text()
	const body: unknown = text.length > 0 ? destr(text) : null
	if (response.status >= 400) {
		const error: ClientErrorBody =
			body !== null && typeof body === "object" && "error" in body
				? ((body as { error: unknown }).error as ClientErrorBody)
				: { code: "INTERNAL", message: response.statusText }
		return { error }
	}
	return { data: body as T }
}

function makeRoutes(
	name: string,
	prefix: string,
	baseUrl: string,
	options: CreateClientOptions<Record<string, unknown>>,
): ModelRoutes<unknown> {
	const base = `${baseUrl}${prefix}`
	return {
		list: (query?: ListQuery) =>
			call<Paginated<unknown>>(new Request(buildListUrl(base, name, query), { headers: headerRecord(options) }), options),
		get: (id: string) =>
			call<unknown>(new Request(`${base}/${name}/${encodeURIComponent(id)}`, { headers: headerRecord(options) }), options),
		create: (data: Partial<unknown>) =>
			call<unknown>(
				new Request(`${base}/${name}`, {
					method: "POST",
					headers: { ...headerRecord(options), "content-type": "application/json" },
					body: JSON.stringify(data),
				}),
				options,
			),
		update: (id: string, data: Partial<unknown>) =>
			call<unknown>(
				new Request(`${base}/${name}/${encodeURIComponent(id)}`, {
					method: "PATCH",
					headers: { ...headerRecord(options), "content-type": "application/json" },
					body: JSON.stringify(data),
				}),
				options,
			),
		delete: (id: string) =>
			call<null>(
				new Request(`${base}/${name}/${encodeURIComponent(id)}`, {
					method: "DELETE",
					headers: headerRecord(options),
				}),
				options,
			),
	}
}

/**
 * Create a typed RPC client inferred from the app's models.
 *
 * Eden-Treaty-style: no codegen, no build step. Each resource becomes a
 * namespace with the five REST operations (`list`, `get`, `create`, `update`,
 * `delete`). By default the client runs in-process against a `compose(app)`
 * handler (SSR-safe, no network hop); with no handler it falls back to
 * `fetch`, addressing `baseUrl`.
 *
 * Responses are discriminated `ApiResponse`s: HTTP errors are returned as
 * `{ error }`, never thrown; only transport failures reject.
 *
 * @typeParam TModels - The model map (`Record<string, Model>`).
 *
 * @param options - Models plus optional handler/base URL/prefix/headers.
 * @returns The typed client.
 *
 * @example
 * ```ts
 * const api = createClient({ models: { posts: Post }, handler: compose(app) })
 * const { data } = await api.posts.list({ page: 1, with: "author" })
 * const { data } = await api.posts.update(data.id, { title: "New" })
 * ```
 *
 * @see Client
 * @see CreateClientOptions
 * @see ModelRoutes
 */
export function createClient<TModels extends Record<string, unknown>>(
	options: CreateClientOptions<TModels>,
): Client<TModels> {
	const baseUrl = options.baseUrl ?? "http://kwiva.local"
	const prefix = options.apiPrefix ?? "/api"
	const runtimeOptions = options as unknown as CreateClientOptions<Record<string, unknown>>
	const client: Record<string, ModelRoutes<unknown>> = {}
	for (const name of Object.keys(options.models)) {
		client[name] = makeRoutes(name, prefix, baseUrl, runtimeOptions)
	}
	return client as Client<TModels>
}
