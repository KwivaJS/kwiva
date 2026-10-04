// The WHERE/HVING condition engine — the Eloquent-grade condition family
// (orWhere, whereIn, whereNull, whereBetween, whereRaw, whereColumn, nested
// groups). Values are always bound through Drizzle's `sql` template; field and
// operator names are validated against the model IR.
//
// See docs/framework/foundation/03-data-layer-models.md.

import { sql, type SQL } from "drizzle-orm"
import type { FieldKind } from "@kwiva/schema"

import { encodeValue } from "./sql-types.js"

/**
 * Comparison operators supported in `where`/`having` conditions.
 */
export type WhereOperator =
	| "="
	| "!="
	| "<>"
	| ">"
	| ">="
	| "<"
	| "<="
	| "like"
	| "not like"
	| "ilike"
	| "not ilike"
	| "in"
	| "not in"
	| "is"
	| "is not"

const SAFE_OPERATORS: ReadonlySet<string> = new Set<string>([
	"=",
	"!=",
	"<>",
	">",
	">=",
	"<",
	"<=",
	"like",
	"not like",
	"ilike",
	"not ilike",
	"in",
	"not in",
	"is",
	"is not",
])

/**
 * Thrown when a query references a field the model IR does not define.
 *
 * This is what feeds the `422 VALIDATION` responses in the generated REST
 * routes: unknown fields never reach the SQL layer.
 *
 * @see UnknownRelationError
 */
export class UnknownFieldError extends Error {
	constructor(
		public readonly model: string,
		public readonly field: string,
	) {
		super(`unknown field "${field}" on model "${model}"`)
		this.name = "UnknownFieldError"
	}
}

/** Build a bound SQL fragment from a tagged template. */
export function rawFragment(strings: TemplateStringsArray, values: unknown[]): SQL {
	const parts: SQL[] = []
	for (let index = 0; index < strings.length; index++) {
		const chunk = strings[index]
		if (chunk !== undefined && chunk.length > 0) parts.push(sql.raw(chunk))
		if (index < values.length) parts.push(sql`${values[index]}`)
	}
	if (parts.length === 0) return sql.raw("")
	return sql.join(parts, sql.raw(""))
}

/** A single condition fragment, paired with the boolean that joins it. */
interface Fragment {
	connector: "and" | "or"
	sql: SQL
}

/**
 * A list of WHERE conditions with a fluent, Eloquent-shaped surface.
 *
 * Instances nest: `where((q) => q.where(...).orWhere(...))` creates a child
 * `Conditions`, builds it, and embeds the parenthesized group.
 *
 * @see QueryBuilder
 */
export class Conditions {
	private readonly fragments: Fragment[] = []

	/**
	 * @param columns - Resolves a field name to its storage kind (or `undefined`).
	 * @param modelName - The model name used in `UnknownFieldError`.
	 */
	constructor(
		private readonly columns: () => Map<string, FieldKind>,
		private readonly modelName: string,
	) {}

	/** Whether any condition has been added. */
	get isEmpty(): boolean {
		return this.fragments.length === 0
	}

	private push(connector: "and" | "or", fragment: SQL): this {
		this.fragments.push({ connector, sql: fragment })
		return this
	}

	private assertField(field: string): FieldKind {
		const kind = this.columns().get(field)
		if (kind === undefined) throw new UnknownFieldError(this.modelName, field)
		return kind
	}

	/** Add an equality condition, or a record of equality conditions. */
	where(field: string, value: unknown): this
	where(field: string, operator: WhereOperator, value: unknown): this
	where(record: Record<string, unknown>): this
	where(fn: (conditions: Conditions) => void): this
	where(
		fieldOrRecordOrFn: string | Record<string, unknown> | ((conditions: Conditions) => void),
		operatorOrValue?: WhereOperator | unknown,
		maybeValue?: unknown,
	): this {
		return this.add("and", fieldOrRecordOrFn, operatorOrValue, maybeValue, arguments.length)
	}

	/** Add an OR-joined condition (same overloads as `where`). */
	orWhere(field: string, value: unknown): this
	orWhere(field: string, operator: WhereOperator, value: unknown): this
	orWhere(record: Record<string, unknown>): this
	orWhere(fn: (conditions: Conditions) => void): this
	orWhere(
		fieldOrRecordOrFn: string | Record<string, unknown> | ((conditions: Conditions) => void),
		operatorOrValue?: WhereOperator | unknown,
		maybeValue?: unknown,
	): this {
		return this.add("or", fieldOrRecordOrFn, operatorOrValue, maybeValue, arguments.length)
	}

	private add(
		connector: "and" | "or",
		fieldOrRecordOrFn: string | Record<string, unknown> | ((conditions: Conditions) => void),
		operatorOrValue: WhereOperator | unknown,
		maybeValue: unknown,
		argCount: number,
	): this {
		if (typeof fieldOrRecordOrFn === "function") {
			const child = new Conditions(this.columns, this.modelName)
			fieldOrRecordOrFn(child)
			if (child.isEmpty) return this
			return this.push(connector, sql`(${child.build()!})`)
		}
		if (typeof fieldOrRecordOrFn === "object" && fieldOrRecordOrFn !== null) {
			for (const [key, value] of Object.entries(fieldOrRecordOrFn)) {
				this.push(connector, this.comparison(key, "=", value))
			}
			return this
		}
		const hasOperator = argCount >= 3
		const operator = (hasOperator ? operatorOrValue : "=") as WhereOperator
		const value = hasOperator ? maybeValue : operatorOrValue
		return this.push(connector, this.comparison(fieldOrRecordOrFn, operator, value))
	}

	/** `where field in (…)` (and the `or` variant). */
	whereIn(field: string, values: readonly unknown[]): this {
		return this.push("and", this.comparison(field, "in", values))
	}

	/** `where field not in (…)`. */
	whereNotIn(field: string, values: readonly unknown[]): this {
		return this.push("and", this.comparison(field, "not in", values))
	}

	/** `where field is null`. */
	whereNull(field: string): this {
		return this.push("and", this.comparison(field, "is", null))
	}

	/** `where field is not null`. */
	whereNotNull(field: string): this {
		return this.push("and", this.comparison(field, "is not", null))
	}

	/** `where field between min and max` (inclusive). */
	whereBetween(field: string, range: readonly [unknown, unknown]): this {
		const kind = this.assertField(field)
		return this.push(
			"and",
			sql`${sql.identifier(field)} between ${encodeValue(kind, range[0])} and ${encodeValue(kind, range[1])}`,
		)
	}

	/** `where field not between min and max`. */
	whereNotBetween(field: string, range: readonly [unknown, unknown]): this {
		const kind = this.assertField(field)
		return this.push(
			"and",
			sql`${sql.identifier(field)} not between ${encodeValue(kind, range[0])} and ${encodeValue(kind, range[1])}`,
		)
	}

	/** Add a raw SQL fragment. Use the tagged-template form to bind values. */
	whereRaw(fragment: string): this
	whereRaw(strings: TemplateStringsArray, ...values: unknown[]): this
	whereRaw(first: string | TemplateStringsArray, ...values: unknown[]): this {
		if (typeof first === "string") return this.push("and", sql.raw(first))
		return this.push("and", rawFragment(first, values))
	}

	/** `where <left> <op> <right>` comparing two columns. */
	whereColumn(left: string, operator: WhereOperator, right: string): this
	whereColumn(left: string, right: string): this
	whereColumn(left: string, operatorOrRight: WhereOperator | string, maybeRight?: string): this {
		this.assertField(left)
		const hasOperator = arguments.length >= 3
		const operator = (hasOperator ? operatorOrRight : "=") as WhereOperator
		const right = (hasOperator ? maybeRight : operatorOrRight) as string
		if (!SAFE_OPERATORS.has(operator)) throw new Error(`unsupported operator "${operator}"`)
		this.assertField(right)
		return this.push("and", sql`${sql.identifier(left)} ${sql.raw(operator)} ${sql.identifier(right)}`)
	}

	private comparison(field: string, operator: WhereOperator, value: unknown): SQL {
		const kind = this.assertField(field)
		if (!SAFE_OPERATORS.has(operator)) throw new Error(`unsupported operator "${operator}"`)
		if (operator === "is" || operator === "is not") {
			const keyword = operator === "is" ? "is" : "is not"
			if (value === null) return sql`${sql.identifier(field)} ${sql.raw(keyword)} null`
			return sql`${sql.identifier(field)} ${sql.raw(keyword)} ${encodeValue(kind, value)}`
		}
		if (operator === "in" || operator === "not in") {
			const list = Array.isArray(value) ? value : []
			if (list.length === 0) return operator === "in" ? sql`0 = 1` : sql`1 = 1`
			const placeholders = sql.join(
				list.map((item) => sql`${encodeValue(kind, item)}`),
				sql`, `,
			)
			return sql`${sql.identifier(field)} ${sql.raw(operator)} (${placeholders})`
		}
		return sql`${sql.identifier(field)} ${sql.raw(operator)} ${encodeValue(kind, value)}`
	}

	/**
	 * Combine all fragments into one SQL expression.
	 *
	 * @returns The combined SQL, or `undefined` when no conditions exist.
	 */
	build(): SQL | undefined {
		if (this.fragments.length === 0) return undefined
		const [first, ...rest] = this.fragments as [Fragment, ...Fragment[]]
		let combined = first.sql
		for (const fragment of rest) {
			combined = sql`${combined} ${sql.raw(fragment.connector)} ${fragment.sql}`
		}
		return combined
	}
}
