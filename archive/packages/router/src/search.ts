// Typed + validated search params. See docs/framework/frontend/01-routing.md.

import { validateSync, type StandardSchema } from "@kwiva/schema"

/**
 * Raised when `validateSearch` rejects the incoming search params.
 *
 * @see validateSearch
 */
export class SearchValidationError extends Error {
	readonly code = "BAD_REQUEST"
	readonly status = 400
	constructor(
		/** The field paths that failed validation. */
		public readonly issues: Array<{ path: Array<string | number>; message: string }>,
	) {
		super("invalid search parameters")
		this.name = "SearchValidationError"
	}
}

/**
 * Parse a raw query string into a record (repeated keys become arrays).
 *
 * @param search - The query string (with or without `?`).
 */
export function parseSearch(search: string): Record<string, string | string[]> {
	const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search)
	const out: Record<string, string | string[]> = {}
	for (const key of new Set(params.keys())) {
		const values = params.getAll(key)
		out[key] = values.length > 1 ? values : values[0]!
	}
	return out
}

/**
 * Validate + type search params against a Standard Schema.
 *
 * @param schema - The `validateSearch` schema (or `undefined` for pass-through).
 * @param search - The parsed search record.
 * @returns The validated search object.
 * @throws `SearchValidationError` when validation fails.
 */
export function validateSearch<T>(
	schema: StandardSchema<T> | undefined,
	search: Record<string, string | string[]>,
): T {
	if (schema === undefined) return search as unknown as T
	const result = validateSync(schema, search)
	if (result.success) return result.value
	throw new SearchValidationError(
		result.issues.map((issue) => ({ path: issue.path, message: issue.message })),
	)
}
