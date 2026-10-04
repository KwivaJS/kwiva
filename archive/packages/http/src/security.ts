// CORS + rate limiting — the runtime half of the `cors` / `rateLimit` route
// rules. Owned implementation (no engine dependency) so it works on every
// web-standard runtime.
// See docs/framework/server/02-server-capabilities.md.

import type { CorsRule, RateLimitRule } from "./manifest.js"

/** Resolve the allowed origin for a request, if any. */
export function resolveOrigin(rule: CorsRule, origin: string | null): string | null {
	if (origin === null) return null
	const { origin: allowed } = rule
	if (allowed === undefined) return origin
	if (typeof allowed === "string") return allowed === "*" || allowed === origin ? origin : null
	if (Array.isArray(allowed)) return allowed.includes(origin) ? origin : null
	return allowed(origin) ? origin : null
}

/**
 * Build the CORS response headers for a request.
 *
 * @param request - The incoming request (for `Origin`).
 * @param rule - The CORS rule.
 * @returns Headers to merge onto the response (empty when not applicable).
 */
export function corsHeaders(request: Request, rule: CorsRule): Record<string, string> {
	const origin = resolveOrigin(rule, request.headers.get("origin"))
	if (origin === null) return {}
	const headers: Record<string, string> = {
		"access-control-allow-origin": origin,
		"vary": "Origin",
	}
	if (rule.credentials === true) headers["access-control-allow-credentials"] = "true"
	if (rule.exposedHeaders !== undefined) headers["access-control-expose-headers"] = rule.exposedHeaders.join(", ")
	return headers
}

/**
 * Answer a CORS preflight request (`OPTIONS` + `Access-Control-Request-Method`).
 *
 * @param request - The incoming request.
 * @param rule - The CORS rule.
 * @returns A `204` preflight response, or `undefined` when not a preflight.
 */
export function corsPreflight(request: Request, rule: CorsRule): Response | undefined {
	if (request.method !== "OPTIONS") return undefined
	if (request.headers.get("access-control-request-method") === null) return undefined
	const headers = new Headers(corsHeaders(request, rule))
	const methods = rule.methods ?? ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
	headers.set("access-control-allow-methods", methods.join(", "))
	const allowedHeaders = rule.allowedHeaders ?? ["content-type", "authorization"]
	headers.set("access-control-allow-headers", allowedHeaders.join(", "))
	if (rule.maxAge !== undefined) headers.set("access-control-max-age", String(rule.maxAge))
	return new Response(null, { status: 204, headers })
}

/** The outcome of a rate-limit check. */
export interface RateLimitResult {
	allowed: boolean
	/** Requests remaining in the current window. */
	remaining: number
	/** Unix epoch (ms) when the window resets. */
	reset: number
	/** Seconds to wait before retrying (when blocked). */
	retryAfter: number
}

/**
 * A fixed-window in-memory rate limiter.
 *
 * @see RateLimitRule
 */
export class RateLimiter {
	private readonly windows = new Map<string, { count: number; reset: number }>()

	/** Check + consume one request against a rule. */
	check(key: string, rule: RateLimitRule): RateLimitResult {
		const now = Date.now()
		const windowMs = rule.per * 1000
		let window = this.windows.get(key)
		if (window === undefined || now >= window.reset) {
			window = { count: 0, reset: now + windowMs }
			this.windows.set(key, window)
		}
		window.count += 1
		const allowed = window.count <= rule.max
		return {
			allowed,
			remaining: Math.max(0, rule.max - window.count),
			reset: window.reset,
			retryAfter: allowed ? 0 : Math.max(1, Math.ceil((window.reset - now) / 1000)),
		}
	}

	/** Clear all windows (testing). */
	clear(): void {
		this.windows.clear()
	}
}

/** The default shared rate limiter. */
export const rateLimiter: RateLimiter = new RateLimiter()

/** Derive the default rate-limit key (client IP, else a constant). */
export function defaultRateLimitKey(ctx: { headers: Record<string, string>; state: Record<string, unknown> }): string {
	const userId = ctx.state.userId
	if (typeof userId === "string") return `user:${userId}`
	const forwarded = ctx.headers["x-forwarded-for"]
	if (forwarded !== undefined) return `ip:${forwarded.split(",")[0]!.trim()}`
	return `ip:${ctx.headers["x-real-ip"] ?? "unknown"}`
}
