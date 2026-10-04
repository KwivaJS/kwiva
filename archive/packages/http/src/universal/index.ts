/**
 * Universal (runtime-agnostic) HTTP helpers.
 *
 * Everything here works on any web-standard runtime (Bun, Deno, Node 18+,
 * Cloudflare Workers, Vercel Edge). No engine imports.
 *
 * @module
 */

import type { RequestContext } from "../context.js"

/** Resolve the best-effort client IP from proxy headers. */
export function clientIp(request: Request | { headers: Headers | Record<string, string> }): string | undefined {
	const headers = request.headers
	const get = (name: string): string | null =>
		headers instanceof Headers ? headers.get(name) : (headers as Record<string, string>)[name] ?? null
	const forwarded = get("x-forwarded-for")
	if (forwarded !== null) return forwarded.split(",")[0]?.trim()
	return get("x-real-ip") ?? get("cf-connecting-ip") ?? undefined
}

/** Build the canonical object URL from a base + path. */
export function joinUrl(base: string, path: string): string {
	const left = base.endsWith("/") ? base.slice(0, -1) : base
	const right = path.startsWith("/") ? path : `/${path}`
	return `${left}${right}`
}

/** Whether the request is a websocket upgrade. */
export function isWebSocketUpgrade(request: Request): boolean {
	return (request.headers.get("upgrade") ?? "").toLowerCase() === "websocket"
}

/** Read a header from a `RequestContext` (lowercased). */
export function contextHeader(ctx: RequestContext, name: string): string | undefined {
	return ctx.headers[name.toLowerCase()]
}
