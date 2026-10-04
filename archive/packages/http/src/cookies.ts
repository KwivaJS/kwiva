// Cookie parsing/serialization via `cookie` (jshttp). See docs/framework/server/03-api-design.md.

import { parseCookie, stringifySetCookie } from "cookie"

/**
 * Attributes controlling how a `Set-Cookie` header is serialized.
 *
 * All attributes map 1:1 to the RFC 6265 `Set-Cookie` directives.
 *
 * @see serializeCookie
 */
export interface CookieOptions {
	/** Cookie path (defaults to `/`). */
	path?: string
	/** Cookie domain. */
	domain?: string
	/** Maximum age in seconds (floored when fractional). */
	maxAge?: number
	/** Explicit expiration date. */
	expires?: Date
	/** Restrict access to HTTP requests only (invisible to JS). */
	httpOnly?: boolean
	/** Only send over HTTPS. */
	secure?: boolean
	/** SameSite policy. */
	sameSite?: "strict" | "lax" | "none"
}

/** Parse a `Cookie` request header into a name→value record. */
export function parseCookies(header: string | null | undefined): Record<string, string> {
	if (header === null || header === undefined || header.length === 0) return {}
	const parsed = parseCookie(header)
	const result: Record<string, string> = {}
	for (const [name, value] of Object.entries(parsed)) {
		if (value !== undefined) result[name] = value
	}
	return result
}

/** Serialize a single `Set-Cookie` header value. */
export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
	const cookie: Parameters<typeof stringifySetCookie>[0] = { name, value, path: options.path ?? "/" }
	if (options.domain !== undefined) cookie.domain = options.domain
	if (options.maxAge !== undefined) cookie.maxAge = Math.floor(options.maxAge)
	if (options.expires !== undefined) cookie.expires = options.expires
	if (options.httpOnly !== undefined) cookie.httpOnly = options.httpOnly
	if (options.secure !== undefined) cookie.secure = options.secure
	if (options.sameSite !== undefined) cookie.sameSite = options.sameSite
	return stringifySetCookie(cookie)
}

/** Build a `Headers` object carrying one or more `Set-Cookie` values. */
export function cookieHeaders(cookies: Array<{ name: string; value: string; options?: CookieOptions }>): Headers {
	const headers = new Headers()
	for (const cookie of cookies) {
		headers.append("set-cookie", serializeCookie(cookie.name, cookie.value, cookie.options))
	}
	return headers
}
