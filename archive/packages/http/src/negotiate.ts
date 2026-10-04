// Content negotiation + content-type-aware body parsing (RFC 9110 §12).
// See docs/framework/server/02-server-capabilities.md.

import accepts from "accepts"

/**
 * A parsed `Accept` entry.
 *
 * @see parseAccept
 */
export interface AcceptEntry {
	/** Fully qualified media type, e.g. `application/json`. */
	mediaType: string
	/** Numeric quality (0–1). */
	quality: number
	/** Specificity score (higher = more specific). */
	specificity: number
}

/**
 * Parse an `Accept` (or `Accept-*`) header into ranked entries.
 *
 * @param header - The raw header value.
 * @returns Entries sorted by quality then specificity (descending).
 */
export function parseAccept(header: string | undefined | null): AcceptEntry[] {
	if (header === undefined || header === null || header.trim().length === 0) return []
	const entries: AcceptEntry[] = []
	for (const part of header.split(",")) {
		const [rawType, ...params] = part.trim().split(";")
		if (rawType === undefined || rawType.length === 0) continue
		const type = rawType.trim().toLowerCase()
		let quality = 1
		for (const param of params) {
			const [key, value] = param.trim().split("=")
			if (key === "q" && value !== undefined) quality = Number(value)
		}
		const [top, sub] = type.split("/")
		const specificity = type === "*/*" ? 0 : sub === "*" ? 1 : 2
		entries.push({ mediaType: type, quality: Number.isNaN(quality) ? 0 : quality, specificity })
		void top
	}
	return entries.sort((a, b) => b.quality - a.quality || b.specificity - a.specificity)
}

/**
 * Select the best offered media type for an `Accept` header.
 *
 * @param accept - The raw `Accept` header (empty means "any").
 * @param offers - The media types the route can produce.
 * @returns The chosen media type, or `null` when negotiation fails (→ 406).
 */
export function selectMediaType(accept: string | undefined | null, offers: readonly string[]): string | null {
	if (offers.length === 0) return null
	if (accept === undefined || accept === null || accept.trim().length === 0) return offers[0] ?? null
	// Delegate negotiation to the `accepts` engine (which uses `negotiator`).
	const request = { headers: { accept } } as unknown as Parameters<typeof accepts>[0]
	const selected = accepts(request).types([...offers])
	return typeof selected === "string" ? selected : null
}

/** Whether a media range (which may contain `*`) matches a concrete type. */
function matchMedia(range: string, mediaType: string): boolean {
	if (range === "*/*") return true
	const [rangeTop, rangeSub] = range.split("/")
	const [typeTop, typeSub] = mediaType.toLowerCase().split("/")
	if (rangeTop !== typeTop) return false
	return rangeSub === "*" || rangeSub === typeSub
}

/**
 * Get a single uploaded file from a parsed multipart body.
 *
 * @param body - The parsed body (a `FormData` for multipart/form-data).
 * @param field - The form field name.
 * @returns The `File`, or `undefined`.
 */
export function getFile(body: unknown, field: string): File | undefined {
	if (!(body instanceof FormData)) return undefined
	const value = body.get(field)
	return value instanceof File ? value : undefined
}

/**
 * Get every uploaded file for a form field.
 *
 * @param body - The parsed body (a `FormData` for multipart/form-data).
 * @param field - The form field name.
 * @returns The matching `File`s.
 */
export function getFiles(body: unknown, field: string): File[] {
	if (!(body instanceof FormData)) return []
	return body.getAll(field).filter((value): value is File => value instanceof File)
}

/**
 * Parse a request body according to its `Content-Type`.
 *
 * Supports JSON, `application/x-www-form-urlencoded`, and
 * `multipart/form-data`. `GET`/`HEAD`/`DELETE` return `undefined`.
 *
 * @param request - The incoming request.
 * @returns The parsed body, or `undefined` when there is none.
 */
export async function parseRequestBody(request: Request): Promise<unknown> {
	if (request.method === "GET" || request.method === "HEAD" || request.method === "DELETE") return undefined
	const contentType = (request.headers.get("content-type") ?? "").toLowerCase()
	if (contentType.includes("application/json")) {
		const text = await request.text()
		return text.length === 0 ? undefined : JSON.parse(text)
	}
	if (contentType.includes("application/x-www-form-urlencoded")) {
		const text = await request.text()
		return Object.fromEntries(new URLSearchParams(text))
	}
	if (contentType.includes("multipart/form-data")) {
		return request.formData()
	}
	if (contentType.includes("text/")) {
		return request.text()
	}
	// No declared content type: attempt JSON, else raw text.
	const text = await request.text()
	if (text.length === 0) return undefined
	try {
		return JSON.parse(text)
	} catch {
		return text
	}
}
