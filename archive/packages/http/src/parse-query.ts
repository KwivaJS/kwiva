// Query-string parsing via `ufo` (the same URL toolkit h3/Nitro use).
// See docs/framework/server/03-api-design.md. Repeated keys become arrays.

import { parseQuery as ufoParseQuery, stringifyQuery as ufoStringifyQuery } from "ufo"

/**
 * A single query-string value. Repeated keys become arrays, so a key holds
 * either one string or a list of strings.
 *
 * @see QueryRecord
 */
export type QueryValue = string | string[]

/**
 * A parsed query string as a plain record of key → value(s).
 *
 * @see parseQuery
 */
export type QueryRecord = Record<string, QueryValue>

/** Parse a URL search string (with or without a leading `?`). */
export function parseQuery(search: string): QueryRecord {
	return ufoParseQuery(search) as QueryRecord
}

/** Serialize a record back into a query string. */
export function stringifyQuery(record: QueryRecord): string {
	return ufoStringifyQuery(record)
}

/** First value for a key (useful for `?page=2` style params). */
export function queryValue(record: QueryRecord, key: string): string | undefined {
	const value = record[key]
	if (value === undefined) return undefined
	return Array.isArray(value) ? value[0] : value
}
