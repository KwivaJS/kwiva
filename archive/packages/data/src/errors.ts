// Shared model-layer errors. Kept in a leaf module so both the query builder
// and the model runtime can import them without a cycle.

/**
 * Thrown by `findOrFail` when a row cannot be found.
 *
 * Carries `code = "NOT_FOUND"` and `status = 404`, which the HTTP pipeline's
 * `toErrorResponse` recognizes structurally — so a `findOrFail` inside a
 * handler renders a proper 404 JSON response without an explicit catch.
 *
 * @see ModelNotFoundError
 */
export class ModelNotFoundError extends Error {
	/** Maps to the `NOT_FOUND` taxonomy code (B007/B008). */
	readonly code = "NOT_FOUND"
	/** HTTP status for this error. */
	readonly status = 404
	constructor(
		/** The model name that was queried. */
		public readonly model: string,
		/** The primary-key value that was not found. */
		public readonly id: unknown,
	) {
		super(`no ${model} found for id ${String(id)}`)
		this.name = "ModelNotFoundError"
	}
}

/**
 * Thrown when a query references a relation the model IR does not define.
 *
 * @see ModelNotFoundError
 */
export class UnknownRelationError extends Error {
	constructor(
		/** The model name that was queried. */
		public readonly model: string,
		/** The relation name that was not found. */
		public readonly relation: string,
	) {
		super(`unknown relation "${relation}" on model "${model}"`)
		this.name = "UnknownRelationError"
	}
}

/**
 * Thrown by `sole()` when the query matches more than one row.
 *
 * @see ModelNotFoundError
 */
export class MultipleRecordsFoundError extends Error {
	/** Maps to the `CONFLICT` taxonomy code. */
	readonly code = "CONFLICT"
	/** HTTP status for this error. */
	readonly status = 409
	constructor(
		/** The model name that was queried. */
		public readonly model: string,
		/** The number of rows matched. */
		public readonly count: number,
	) {
		super(`expected exactly one ${model} but found ${String(count)}`)
		this.name = "MultipleRecordsFoundError"
	}
}
