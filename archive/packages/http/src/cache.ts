// In-memory response cache + HTTP cache/conditional-request helpers
// (Nitro-grade `cache` route rule without an engine dependency).
// See docs/framework/server/05-caching.md.

import type { CacheRule } from "./manifest.js"

import etag from "etag"
import fresh from "fresh"
import { createStorage, type Storage } from "unstorage"

/** A stored cache entry. */
interface CacheEntry {
	body: string
	status: number
	headers: Record<string, string>
	etag: string
	expiresAt: number
	staleUntil: number
}

/**
 * A pluggable cache backend (async; backed by unstorage mounts).
 *
 * @see MemoryCache
 */
export interface CacheStore {
	get(key: string): Promise<CacheEntry | undefined>
	set(key: string, entry: CacheEntry): Promise<void>
	delete(key: string): Promise<void>
}

/**
 * The default in-memory cache backend, built on the `unstorage` engine.
 *
 * A single process, memory driver. Pass any other unstorage `Storage` (redis,
 * kv, …) to back the same `CacheStore` shape across instances.
 *
 * @see CacheStore
 */
export class MemoryCache implements CacheStore {
	private readonly storage: Storage

	constructor(storage: Storage = createStorage()) {
		this.storage = storage
	}

	async get(key: string): Promise<CacheEntry | undefined> {
		const entry = await this.storage.getItem<CacheEntry>(key)
		if (entry === null || entry === undefined) return undefined
		if (Date.now() > entry.staleUntil) {
			await this.storage.removeItem(key)
			return undefined
		}
		return entry
	}

	async set(key: string, entry: CacheEntry): Promise<void> {
		await this.storage.setItem(key, entry)
	}

	async delete(key: string): Promise<void> {
		await this.storage.removeItem(key)
	}

	/** Remove every entry (testing). */
	async clear(): Promise<void> {
		await this.storage.clear()
	}

	/** Number of live entries. */
	async size(): Promise<number> {
		return (await this.storage.getKeys()).length
	}
}

/** The default shared in-memory cache. */
export const cacheStore: MemoryCache = new MemoryCache()

/** Options for caching a computed response. */
export interface CacheWriteOptions {
	/** The rule driving TTL/SWR. */
	rule: CacheRule
	/** The produced response. */
	response: Response
	/** Whether to advertise `cache-control` to clients. */
	sendCacheControl?: boolean
}

/** Compute a stable cache key for a request + rule. */
export function cacheKey(method: string, url: URL, rule: CacheRule): string {
	const allowQuery = rule.allowQuery
	let query = ""
	if (allowQuery === true) query = url.search
	else if (Array.isArray(allowQuery)) {
		const params = new URLSearchParams()
		for (const name of allowQuery) {
			const value = url.searchParams.get(name)
			if (value !== null) params.set(name, value)
		}
		query = params.toString()
	}
	return `${method}:${url.pathname}${query.length > 0 ? `?${query}` : ""}`
}

/**
 * Parse a `Cache-Control` response header into a directive map.
 *
 * @param value - The raw header value.
 */
export function parseCacheControl(value: string | null): Record<string, string | true> {
	const directives: Record<string, string | true> = {}
	if (value === null) return directives
	for (const part of value.split(",")) {
		const [key, raw] = part.trim().split("=")
		if (key === undefined || key.length === 0) continue
		directives[key.toLowerCase()] = raw === undefined ? true : raw.replace(/"/g, "")
	}
	return directives
}

/** Whether a `Cache-Control` header opts a response out of storage. */
export function isNoStore(value: string | null): boolean {
	const directives = parseCacheControl(value)
	if (directives["no-store"] === true || directives["private"] === true || directives["no-cache"] === true) return true
	const shared = directives["s-maxage"] ?? directives["max-age"]
	return shared !== undefined && shared !== true && Number(shared) <= 0
}

/** Synthesize a `Cache-Control` header from a rule. */
export function cacheControlFor(rule: CacheRule): string {
	const maxAge = rule.maxAge ?? 1
	if (!rule.swr) return `max-age=${maxAge}`
	const parts = [`max-age=${maxAge}`, `s-maxage=${maxAge}`]
	if (rule.staleMaxAge !== undefined) parts.push(`stale-while-revalidate=${rule.staleMaxAge}`)
	return parts.join(", ")
}

/** Compute a weak ETag from a response body string (via the `etag` engine). */
export function weakEtag(body: string): string {
	return etag(body, { weak: true })
}

/**
 * Evaluate conditional request headers against an ETag (via the `fresh` engine).
 *
 * @param request - The incoming request.
 * @param etagValue - The response ETag.
 * @returns `true` when the client's cached copy is still fresh (→ 304).
 */
export function isNotModified(request: Request, etagValue: string): boolean {
	const ifNoneMatch = request.headers.get("if-none-match")
	if (ifNoneMatch === null) return false
	return fresh(
		{ "if-none-match": ifNoneMatch } as unknown as Record<string, string | string[] | undefined>,
		{ etag: etagValue } as unknown as Record<string, string | string[] | undefined>,
	)
}

/** Options for `cachedResponse`. */
export interface CachedResponseOptions {
	/** The cache rule. */
	rule: CacheRule
	/** Backend (defaults to the shared in-memory store). */
	store?: CacheStore
}

/** The result of consulting/updating the cache. */
export interface CachedResult {
	response: Response
	status: "HIT" | "STALE" | "MISS"
}

/**
 * Serve a response through the cache, honoring TTL + SWR.
 *
 * @param key - The cache key.
 * @param request - The incoming request (for conditional headers).
 * @param produce - Called on a miss to build the fresh response.
 * @param options - The cache rule + backend.
 * @returns The cached/fresh response with `X-Cache` + cache headers.
 */
export async function cachedResponse(
	key: string,
	request: Request,
	produce: () => Promise<Response> | Response,
	options: CachedResponseOptions,
): Promise<CachedResult> {
	const store = options.store ?? cacheStore
	const rule = options.rule
	const now = Date.now()
	const entry = await store.get(key)

	if (entry !== undefined) {
		const isFresh = now <= entry.expiresAt
		if (isFresh || rule.swr === true) {
			if (isNotModified(request, entry.etag)) {
				return { response: notModified(entry.etag), status: "HIT" }
			}
			if (!isFresh) {
				// stale-while-revalidate: refresh in the background.
				void (async () => {
					const fresh = await produce()
					await storeResponse(store, key, fresh, rule)
				})()
				return { response: replay(entry, rule, "STALE"), status: "STALE" }
			}
			return { response: replay(entry, rule, "HIT"), status: "HIT" }
		}
	}

	const response = await produce()
	if (response.status === 200 || response.status === 203 || response.status === 301 || response.status === 308) {
		const cacheControl = response.headers.get("cache-control")
		if (!isNoStore(cacheControl)) await storeResponse(store, key, response.clone(), rule)
	}
	const headers = new Headers(response.headers)
	headers.set("x-cache", "MISS")
	return { response: new Response(response.body, { status: response.status, headers }), status: "MISS" }
}

async function storeResponse(store: CacheStore, key: string, response: Response, rule: CacheRule): Promise<void> {
	const body = await response.text()
	const maxAge = (rule.maxAge ?? 1) * 1000
	// A finite sentinel (not Infinity) — the store may JSON round-trip entries.
	const staleUntil =
		rule.staleMaxAge !== undefined ? Date.now() + maxAge + rule.staleMaxAge * 1000 : Number.MAX_SAFE_INTEGER
	await store.set(key, {
		body,
		status: response.status,
		headers: Object.fromEntries(response.headers),
		etag: response.headers.get("etag") ?? weakEtag(body),
		expiresAt: Date.now() + maxAge,
		staleUntil,
	})
}

function replay(entry: CacheEntry, rule: CacheRule, status: "HIT" | "STALE"): Response {
	const headers = new Headers(entry.headers)
	headers.set("etag", entry.etag)
	if (rule.cacheStatusHeader !== false) {
		const name = typeof rule.cacheStatusHeader === "string" ? rule.cacheStatusHeader : "x-cache"
		headers.set(name, status)
	}
	if (rule.sendCacheControl !== false) headers.set("cache-control", cacheControlFor(rule))
	return new Response(entry.body, { status: entry.status, headers })
}

/** Build a `304 Not Modified` response. */
export function notModified(etag: string): Response {
	return new Response(null, { status: 304, headers: { etag } })
}

/**
 * Attach an ETag to a response and honor `If-None-Match`.
 *
 * @param request - The incoming request.
 * @param response - The response to decorate.
 * @returns A 304 when fresh, else the response with an `etag` header.
 */
export async function withEtag(request: Request, response: Response): Promise<Response> {
	if (response.status !== 200) return response
	if (response.headers.has("etag")) {
		const etag = response.headers.get("etag")!
		return isNotModified(request, etag) ? notModified(etag) : response
	}
	const body = await response.clone().text()
	const etag = weakEtag(body)
	if (isNotModified(request, etag)) return notModified(etag)
	const headers = new Headers(response.headers)
	headers.set("etag", etag)
	return new Response(response.body, { status: response.status, headers })
}
