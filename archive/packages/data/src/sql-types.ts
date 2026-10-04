// SQL type mapping and value codecs for the Drizzle/SQLite engine.
// The engine is hidden behind @kwiva/data (ADR-0016).

import type { FieldKind } from "@kwiva/schema"

/**
 * The SQL type a `FieldKind` maps to (SQLite storage class).
 *
 * @see sqlTypeFor
 */
export type SqlType = "TEXT" | "INTEGER" | "REAL" | "BLOB"

/**
 * Map a `FieldKind` to its SQLite storage class.
 *
 * `integer`, `boolean`, and `timestamp` → `INTEGER`; `float` → `REAL`;
 * `bytes` → `BLOB`; all string-like kinds (`string`, `text`, `date`, `uuid`,
 * `ulid`, `enum`, `json`) → `TEXT`.
 *
 * @param kind - The field kind.
 * @returns The SQLite storage class.
 */
export function sqlTypeFor(kind: FieldKind): SqlType {
	switch (kind) {
		case "integer":
		case "boolean":
		case "timestamp":
			return "INTEGER"
		case "float":
			return "REAL"
		case "bytes":
			return "BLOB"
		case "string":
		case "text":
		case "date":
		case "uuid":
		case "ulid":
		case "enum":
		case "json":
			return "TEXT"
	}
}

/**
 * Encode a JS value into a SQLite-storable value.
 *
 * `boolean` → `0`/`1`, `timestamp`/`Date` → epoch ms, `json` → JSON string,
 * `bytes` → passed through. `null`/`undefined` → `null`.
 *
 * @param kind - The field kind governing the encoding.
 * @param value - The JS value to encode.
 * @returns The SQLite-storable value.
 *
 * @see decodeValue
 */
export function encodeValue(kind: FieldKind, value: unknown): unknown {
	if (value === undefined || value === null) return null
	switch (kind) {
		case "boolean":
			return value ? 1 : 0
		case "timestamp":
			return value instanceof Date ? value.getTime() : value
		case "json":
			return JSON.stringify(value)
		case "bytes":
			return value
		default:
			return value
	}
}

/**
 * Decode a SQLite value back into its JS representation.
 *
 * The inverse of `encodeValue`: `1`/`0` → boolean, epoch ms → `Date`,
 * JSON string → parsed value. `null`/`undefined` → `null`.
 *
 * @param kind - The field kind governing the decoding.
 * @param value - The raw SQLite value.
 * @returns The decoded JS value.
 *
 * @see encodeValue
 */
export function decodeValue(kind: FieldKind, value: unknown): unknown {
	if (value === undefined || value === null) return null
	switch (kind) {
		case "boolean":
			return value === 1 || value === true
		case "timestamp":
			return typeof value === "number" ? new Date(value) : value
		case "json":
			return typeof value === "string" ? JSON.parse(value) : value
		case "bytes":
			return value
		default:
			return value
	}
}

/**
 * Render a SQL literal for a default value.
 *
 * Used only when generating DDL (defaults embedded in the `CREATE TABLE`
 * statement). String-ish values are quoted with embedded single quotes
 * doubled.
 *
 * @param kind - The field kind.
 * @param value - The default value.
 * @returns The literal SQL text.
 */
export function sqlLiteral(kind: FieldKind, value: unknown): string {
	if (value === null || value === undefined) return "NULL"
	switch (kind) {
		case "boolean":
			return value ? "1" : "0"
		case "timestamp":
			return String(value instanceof Date ? value.getTime() : Number(value))
		case "integer":
		case "float":
			return String(Number(value))
		case "json":
			return `'${JSON.stringify(value).replace(/'/g, "''")}'`
		default:
			return `'${String(value).replace(/'/g, "''")}'`
	}
}
