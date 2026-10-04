// Row serialization — applies computed/accessor values and the model's
// hidden/visible/appends policy. See docs/framework/foundation/03.
//
// `serializeRow` is used by the row instance `toJSON`/`toArray` methods and by
// anything that renders a model row to JSON (generated REST routes, Studio,
// OpenAPI examples).

import type { CompiledModel } from "@kwiva/schema"

import type { Row } from "./query-builder.js"

/**
 * Per-call serialization overrides.
 *
 * @see serializeRow
 */
export interface SerializeOptions {
	/** Extra fields to hide (merged with the model's `hidden`). */
	hidden?: string[]
	/** When set, only these fields are emitted (overrides the model `visible`). */
	visible?: string[]
	/** Extra computed fields to append (merged with the model's `appends`). */
	append?: string[]
}

/** Resolve the effective hidden set for a call. */
function hiddenSet(compiled: CompiledModel, options: SerializeOptions): Set<string> {
	return new Set([...compiled.options.hidden, ...(options.hidden ?? [])])
}

/** Resolve the effective visible allowlist (empty means "all"). */
function visibleSet(compiled: CompiledModel, options: SerializeOptions): Set<string> {
	if (options.visible !== undefined && options.visible.length > 0) return new Set(options.visible)
	return new Set(compiled.options.visible)
}

/** Resolve the effective appended-computed set for a call. */
function appendSet(compiled: CompiledModel, options: SerializeOptions): Set<string> {
	return new Set([...compiled.options.appends, ...(options.append ?? [])])
}

/**
 * Compute accessor/computed values onto a **copy** of the row (read path).
 *
 * Does not mutate the input — dirty-tracking snapshots stay intact.
 *
 * @param compiled - The model's compiled DSL output.
 * @param row - The hydrated row.
 * @returns A new row object with derived keys applied.
 */
export function applyComputed(compiled: CompiledModel, row: Row): Row {
	const out: Row = { ...row }
	if (compiled.attributes !== undefined) {
		for (const [key, attribute] of Object.entries(compiled.attributes)) {
			if (attribute.get !== undefined) out[key] = attribute.get(row)
		}
	}
	if (compiled.computed !== undefined) {
		for (const [key, compute] of Object.entries(compiled.computed)) {
			out[key] = compute(row)
		}
	}
	return out
}

/**
 * Serialize a row to a plain JSON-safe object.
 *
 * Non-mutating: accessor `get`s and `computed` values are written to a new
 * object. Existing columns with an accessor emit the accessor's value;
 * `computed`/non-column accessor keys are emitted only when listed in the
 * model's `appends` (or a per-call `append`). `hidden`/`visible` are honored.
 * Functions (including non-enumerable instance methods) are never emitted.
 *
 * @param compiled - The model's compiled DSL output.
 * @param row - The hydrated row (may carry loaded relations).
 * @param options - Per-call hidden/visible/append overrides.
 * @returns A plain record ready for JSON serialization.
 *
 * @see applyComputed
 */
export function serializeRow(compiled: CompiledModel, row: Row, options: SerializeOptions = {}): Row {
	const hidden = hiddenSet(compiled, options)
	const visible = visibleSet(compiled, options)
	const appends = appendSet(compiled, options)
	const out: Row = {}

	// Base columns (with accessor getters applied to existing keys).
	for (const [key, value] of Object.entries(row)) {
		if (typeof value === "function") continue
		if (hidden.has(key)) continue
		if (visible.size > 0 && !visible.has(key)) continue
		const attribute = compiled.attributes?.[key]
		out[key] = attribute?.get !== undefined ? attribute.get(row) : value
	}

	// Appended computed fields (always derived, only when listed in appends).
	if (compiled.computed !== undefined) {
		for (const [key, compute] of Object.entries(compiled.computed)) {
			if (!appends.has(key)) continue
			if (hidden.has(key)) continue
			if (visible.size > 0 && !visible.has(key)) continue
			out[key] = compute(row)
		}
	}

	// Appended accessors that are not base columns.
	if (compiled.attributes !== undefined) {
		for (const [key, attribute] of Object.entries(compiled.attributes)) {
			if (key in row || appends.has(key) === false || attribute.get === undefined) continue
			if (hidden.has(key)) continue
			if (visible.size > 0 && !visible.has(key)) continue
			out[key] = attribute.get(row)
		}
	}

	return out
}

/**
 * Serialize an array of rows.
 *
 * @param compiled - The model's compiled DSL output.
 * @param rows - The hydrated rows.
 * @param options - Per-call hidden/visible/append overrides.
 * @returns An array of plain records.
 */
export function serializeRows(
	compiled: CompiledModel,
	rows: readonly Row[],
	options: SerializeOptions = {},
): Row[] {
	return rows.map((row) => serializeRow(compiled, row, options))
}
