// The typed query builder — an Eloquent-grade surface over the hidden Drizzle
// engine. See docs/framework/foundation/03-data-layer-models.md.
//
// All values are bound through Drizzle's `sql` template (never interpolated);
// identifiers are quoted via `sql.identifier`. Field/relation names are
// validated against the model IR, which is what powers the 422 responses in
// the generated REST routes (B008).

import { sql, type SQL } from "drizzle-orm"
import pluralize from "pluralize"
import type { CompiledModel, FieldIR, FieldKind, ModelHooks, ModelIR, RelationIR } from "@kwiva/schema"
import { SOFT_DELETE_FIELD } from "@kwiva/schema"

import type { KwivaDatabase, QueryContext } from "./db.js"
import { allColumns } from "./drizzle-adapter.js"
import { decodeValue, encodeValue } from "./sql-types.js"
import { Conditions, UnknownFieldError, type WhereOperator } from "./query-conditions.js"
import { ModelNotFoundError, MultipleRecordsFoundError, UnknownRelationError } from "./errors.js"
import type { RelationHandle } from "./model-relations.js"
import { createRelationHandle } from "./model-relations.js"
import { serializeRow, type SerializeOptions } from "./serialization.js"

export { UnknownFieldError } from "./query-conditions.js"
export { UnknownRelationError } from "./errors.js"
export type { WhereOperator } from "./query-conditions.js"

/**
 * A single database row as a plain record of decoded column values.
 *
 * Rows returned by the builder are hydrated: JSON/text columns are decoded
 * and carry non-enumerable instance methods (`update`, `delete`, `save`, …).
 *
 * @see hydrateRow
 * @see InstanceRow
 */
export type Row = Record<string, unknown>

/**
 * A paginated query result.
 *
 * @typeParam T - The row type being returned.
 *
 * @see QueryBuilder.page
 */
export interface Paginated<T> {
	/** The rows for the current page. */
	data: T[]
	/** Total rows matching the query (ignoring pagination). */
	total: number
	/** The current page number (1-based). */
	page: number
	/** The last available page (at least 1). */
	lastPage: number
}

/**
 * The result of `simplePaginate` — a single "has more" page without a total.
 *
 * @typeParam T - The row type being returned.
 *
 * @see QueryBuilder.simplePaginate
 */
export interface SimplePaginated<T> {
	/** The rows for the current page. */
	data: T[]
	/** The current page number (1-based). */
	page: number
	/** Rows per page. */
	perPage: number
	/** Whether another page exists after this one. */
	hasMore: boolean
}

/**
 * The result of `cursorPaginate` — opaque keyset cursors, no `COUNT(*)`.
 *
 * @typeParam T - The row type being returned.
 *
 * @see QueryBuilder.cursorPaginate
 */
export interface CursorPaginated<T> {
	/** The rows for the current page. */
	data: T[]
	/** Rows per page. */
	perPage: number
	/** Cursor for the next page, or `null` at the end. */
	nextCursor: string | null
	/** Cursor for the previous page, or `null` at the start. */
	prevCursor: string | null
	/** Whether another page exists after this one. */
	hasMore: boolean
}

/**
 * Minimal shape the builder needs from a registered model.
 *
 * The runtime `Model` object satisfies this (and adds optional `compiled` +
 * write methods), so the builder can delegate inserts to the owning model.
 *
 * @see Registry
 */
export interface ModelHandle {
	/** The model's singular camelCase name (e.g. "post"). */
	readonly name: string
	/** The model's compiled IR (fields, relations, options). */
	readonly ir: ModelIR
	/** The compiled DSL output (runtime-only hooks/computed/attributes). */
	readonly compiled?: CompiledModel
	/** Global scopes applied to every query for this model. */
	readonly globalScopes?: readonly GlobalScope[]
	/** Insert a row with model semantics (present on the runtime `Model`). */
	create?(data: Row, ctx?: QueryContext): Promise<Row>
	/** Fetch a row by primary key (present on the runtime `Model`). */
	find?(id: unknown, ctx?: QueryContext): Promise<Row | null>
}

/**
 * The registered-model lookup used by the builder to resolve relations.
 *
 * @see ModelHandle
 */
export type Registry = ReadonlyMap<string, ModelHandle>

/**
 * Runtime-only carrier for a model's merged hook sources (options.hooks +
 * observers), attached to the compiled model by `defineModel`. Lets the
 * builder fire hooks (e.g. `onRetrieved`, `onReplicating`) that observers
 * contribute, without exposing the sources on the public `Model` surface.
 */
export const HOOK_SOURCES = Symbol("kwiva.hookSources")

/**
 * A function applied to every fresh query builder for a model.
 *
 * Registered via `defineModel`'s `globalScopes` option; mirrors Eloquent's
 * global scopes (e.g. a tenant or "published only" default filter).
 *
 * @see QueryBuilder
 */
export type GlobalScope = (query: QueryBuilder) => void

type OrderSpec = Record<string, "asc" | "desc"> | Array<[string, "asc" | "desc"]>

function singular(name: string): string {
	return pluralize.singular(name)
}

/**
 * Resolve a model's primary-key field IR.
 *
 * @param ir - The model IR to inspect.
 * @returns The `FieldIR` marked `primaryKey`.
 * @throws When the model IR has no primary key.
 */
export function primaryKeyField(ir: ModelIR): FieldIR {
	const pk = ir.fields.find((field) => field.primaryKey)
	if (pk === undefined) throw new Error(`model "${ir.name}" has no primary key`)
	return pk
}

/**
 * The non-enumerable instance methods attached to hydrated rows.
 *
 * Present on every row returned by a model query so fluent per-row mutation
 * works out of the box (`post.update({...})`, `post.delete()`, `post.save()`).
 *
 * @see InstanceRow
 * @see hydrateRow
 */
export interface InstanceMethods {
	/** Persist explicit changes to this row; returns the updated row. */
	update(data: Row): Promise<InstanceRow>
	/** Insert-or-update this row (update for hydrated rows). */
	save(): Promise<InstanceRow>
	/** Re-fetch this row from the database. */
	refresh(): Promise<InstanceRow>
	/** Soft- or hard-delete this row (per the model's `softDelete` option). */
	delete(): Promise<void>
	/** Permanently remove a soft-deleted row. */
	forceDelete(): Promise<void>
	/** Restore a soft-deleted row (no-op for hard-delete models). */
	restore(): Promise<void>
	/** Copy this row's data without its primary key/timestamps. */
	replicate(except?: string[]): Row
	/** Replace this row's data in place. */
	fill(data: Row): InstanceRow
	/** Whether the given field(s) (or any field) differ from the original. */
	isDirty(fields?: string[]): boolean
	/** Whether the row has no unsaved changes. */
	isClean(): boolean
	/** The changed fields as a partial row. */
	getDirty(): Row
	/** The original (pre-mutation) value of a field, or the whole snapshot. */
	getOriginal(field?: string): unknown
	/** Hide fields from this row's serialization. */
	makeHidden(...fields: string[]): InstanceRow
	/** Force fields to appear in this row's serialization. */
	makeVisible(...fields: string[]): InstanceRow
	/** Serialize to a plain JSON object (applies hidden/visible/computed). */
	toJSON(options?: SerializeOptions): Row
	/** Serialize to a plain object (alias of `toJSON`). */
	toArray(options?: SerializeOptions): Row
	/** A writable relation handle scoped to this row (`post.relation("comments")`). */
	relation(name: string): RelationHandle
}

/**
 * A hydrated row carrying non-enumerable instance methods (`post.update(…)`).
 *
 * The extra methods don't show up in `JSON.stringify` or `Object.keys` —
 * rows remain plain data for serialization.
 *
 * @see InstanceMethods
 */
export type InstanceRow = Row & InstanceMethods

interface Hydration {
	methods: InstanceMethods
	snapshot: Row
}

function attachInstance(row: Row, methods: InstanceMethods, snapshot: Row, hidden: Set<string>, visible: Set<string>, compiled?: CompiledModel): void {
	const define = (key: string, value: unknown): void => {
		Object.defineProperty(row, key, { value, enumerable: false, configurable: true })
	}
	define("update", methods.update)
	define("save", methods.save)
	define("refresh", methods.refresh)
	define("delete", methods.delete)
	define("forceDelete", methods.forceDelete)
	define("restore", methods.restore)
	define("replicate", methods.replicate)
	define("fill", methods.fill)
	define("isDirty", methods.isDirty)
	define("isClean", methods.isClean)
	define("getDirty", methods.getDirty)
	define("getOriginal", methods.getOriginal)
	define("makeHidden", (...fields: string[]) => {
		for (const field of fields) hidden.add(field)
		return row as InstanceRow
	})
	define("makeVisible", (...fields: string[]) => {
		for (const field of fields) visible.add(field)
		return row as InstanceRow
	})
	define("toJSON", (options: SerializeOptions = {}) => {
		if (compiled === undefined) {
			return Object.fromEntries(Object.entries(row).filter(([, value]) => typeof value !== "function"))
		}
		return serializeRow(compiled, row, {
			...options,
			hidden: [...(options.hidden ?? []), ...hidden],
			visible: options.visible ?? [...visible],
		})
	})
	define("toArray", (options?: SerializeOptions) => (row.toJSON as (o?: SerializeOptions) => Row)(options))
	define("relation", methods.relation)
	void snapshot
}

/**
 * Decode a raw SQLite row into a JS row, attaching hidden instance methods.
 *
 * Values are type-decoded per the field IR (`sql-types.decodeValue`); keys
 * that do not correspond to a column pass through unchanged.
 *
 * @param ir - The model IR used for decoding.
 * @param raw - The raw row from the database.
 * @returns A decoded row.
 *
 * @see InstanceRow
 */
export function hydrateRow(ir: ModelIR, raw: Row): Row {
	const decoded: Row = {}
	const kinds = new Map(allColumns(ir).map((field) => [field.name, field.kind]))
	for (const [key, value] of Object.entries(raw)) {
		const kind = kinds.get(key)
		decoded[key] = kind === undefined ? value : decodeValue(kind, value)
	}
	return decoded
}

interface RelationJoin {
	rel: RelationIR
	targetIR: ModelIR
	sourceColumn: string
	targetColumn: string
}

/**
 * The fluent, typed query builder.
 *
 * Every registered model exposes a builder through its runtime
 * (`Post.query()`). The builder assembles `SELECT`/`UPDATE`/`DELETE`
 * statements over the hidden Drizzle engine and executes them against the
 * model's database.
 *
 * All values are bound through Drizzle's `sql` template (never interpolated);
 * identifiers are quoted via `sql.identifier`, so user-supplied field and
 * operator names can never inject SQL. Field names are validated against the
 * model IR — unknown fields/relations throw (`UnknownFieldError` /
 * `UnknownRelationError`) instead of reaching the SQL layer.
 *
 * Terminal methods return `Promise`s — a Database (even an async one as
 * registered via web-standard `createStorage`) is awaited internally.
 *
 * @typeParam T - The row type. Defaults to `Row`; model runtimes narrow this
 * to the model's inferred row type.
 *
 * @see hydrateRow
 * @see updateModel
 */
export class QueryBuilder<T extends Row = Row> {
	private readonly conditions: Conditions
	private readonly orders: Array<[string, "asc" | "desc"]> = []
	private readonly groups: string[] = []
	private readonly havings: Conditions
	private readonly joins: string[] = []
	private readonly withs: string[] = []
	private readonly withCounts: string[] = []
	private readonly withExistsList: string[] = []
	private readonly withAggregates: Array<{ relation: string; mode: "sum" | "avg" | "min" | "max"; column: string }> = []
	private selected: string[] | undefined
	private limitValue: number | undefined
	private offsetValue: number | undefined

	/**
	 * Construct a builder bound to a model, registry, and database.
	 *
	 * Not exported for direct use — callers obtain builders from a model
	 * runtime (`Model.query()`).
	 *
	 * @param model - The model handle (name + IR).
	 * @param registry - Registry resolving relation targets.
	 * @param db - The underlying database.
	 * @param ctx - Tenant/session context applied to scoped queries.
	 * @param includeTrashed - Whether soft-deleted rows are included.
	 * @param globalScopes - Scopes applied to this query on construction.
	 */
	constructor(
		private readonly model: ModelHandle,
		private readonly registry: Registry,
		private readonly db: KwivaDatabase,
		private readonly ctx: QueryContext = {},
		private includeTrashed = false,
		private readonly globalScopes: GlobalScope[] = [],
	) {
		this.conditions = new Conditions(() => this.columns(), this.model.name)
		this.havings = new Conditions(() => this.columns(), this.model.name)
	}

	/** Disable this model's global scopes for the current query. */
	withoutGlobalScopes(): this {
		this.skipScopes = true
		return this
	}

	private skipScopes = false
	private scopesApplied = false

	/** Apply global scopes once, before the first SQL build. */
	private applyScopes(): void {
		if (this.scopesApplied || this.skipScopes) {
			this.scopesApplied = true
			return
		}
		this.scopesApplied = true
		for (const scope of this.globalScopes) scope(this as unknown as QueryBuilder)
	}

	/** Add a WHERE condition (equality, operator, record, or nested group). */
	where(field: string, value: unknown): this
	where(field: string, operator: WhereOperator, value: unknown): this
	where(record: Record<string, unknown>): this
	where(fn: (conditions: Conditions) => void): this
	where(
		fieldOrRecordOrFn: string | Record<string, unknown> | ((conditions: Conditions) => void),
		operatorOrValue?: WhereOperator | unknown,
		maybeValue?: unknown,
	): this {
		this.delegateWhere("where", fieldOrRecordOrFn, operatorOrValue, maybeValue, arguments.length)
		return this
	}

	/** Add an OR-joined WHERE condition. */
	orWhere(field: string, value: unknown): this
	orWhere(field: string, operator: WhereOperator, value: unknown): this
	orWhere(record: Record<string, unknown>): this
	orWhere(fn: (conditions: Conditions) => void): this
	orWhere(
		fieldOrRecordOrFn: string | Record<string, unknown> | ((conditions: Conditions) => void),
		operatorOrValue?: WhereOperator | unknown,
		maybeValue?: unknown,
	): this {
		this.delegateWhere("orWhere", fieldOrRecordOrFn, operatorOrValue, maybeValue, arguments.length)
		return this
	}

	/** Route a condition to `Conditions` preserving the call arity. */
	private delegateWhere(
		method: "where" | "orWhere",
		fieldOrRecordOrFn: string | Record<string, unknown> | ((conditions: Conditions) => void),
		operatorOrValue: unknown,
		maybeValue: unknown,
		argCount: number,
	): void {
		const apply = (this.conditions[method] as (a: unknown, b?: unknown, c?: unknown) => unknown).bind(this.conditions)
		if (typeof fieldOrRecordOrFn === "string") {
			if (argCount >= 3) apply(fieldOrRecordOrFn, operatorOrValue, maybeValue)
			else apply(fieldOrRecordOrFn, operatorOrValue)
			return
		}
		apply(fieldOrRecordOrFn)
	}

	/** `where field in (…)`. */
	whereIn(field: string, values: readonly unknown[]): this {
		this.conditions.whereIn(field, values)
		return this
	}

	/** `where field not in (…)`. */
	whereNotIn(field: string, values: readonly unknown[]): this {
		this.conditions.whereNotIn(field, values)
		return this
	}

	/** `where field is null`. */
	whereNull(field: string): this {
		this.conditions.whereNull(field)
		return this
	}

	/** `where field is not null`. */
	whereNotNull(field: string): this {
		this.conditions.whereNotNull(field)
		return this
	}

	/** `where field between min and max`. */
	whereBetween(field: string, range: readonly [unknown, unknown]): this {
		this.conditions.whereBetween(field, range)
		return this
	}

	/** `where field not between min and max`. */
	whereNotBetween(field: string, range: readonly [unknown, unknown]): this {
		this.conditions.whereNotBetween(field, range)
		return this
	}

	/** Add a raw WHERE fragment (tagged-template form binds values). */
	whereRaw(fragment: string): this
	whereRaw(strings: TemplateStringsArray, ...values: unknown[]): this
	whereRaw(first: string | TemplateStringsArray, ...values: unknown[]): this {
		const raw = (this.conditions.whereRaw as (...args: unknown[]) => void).bind(this.conditions)
		raw(first, ...values)
		return this
	}

	/** Compare two columns (`where a = b`). */
	whereColumn(left: string, operator: WhereOperator, right: string): this
	whereColumn(left: string, right: string): this
	whereColumn(left: string, operatorOrRight: WhereOperator | string, maybeRight?: string): this {
		if (arguments.length >= 3) this.conditions.whereColumn(left, operatorOrRight as WhereOperator, maybeRight as string)
		else this.conditions.whereColumn(left, operatorOrRight as string)
		return this
	}

	/**
	 * Constrain by a relation's existence (`whereHas`), optionally scoping
	 * conditions on the related model.
	 *
	 * @param relation - The relation name.
	 * @param fn - Optional predicate over the related model's columns.
	 * @returns `this` for chaining.
	 */
	whereHas(relation: string, fn?: (conditions: Conditions) => void): this {
		return this.pushRelationExists("and", relation, fn, false)
	}

	/** Inverse of `whereHas`. */
	whereDoesntHave(relation: string, fn?: (conditions: Conditions) => void): this {
		return this.pushRelationExists("and", relation, fn, true)
	}

	/** OR variant of `whereHas`. */
	orWhereHas(relation: string, fn?: (conditions: Conditions) => void): this {
		return this.pushRelationExists("or", relation, fn, false)
	}

	/** OR variant of `whereDoesntHave`. */
	orWhereDoesntHave(relation: string, fn?: (conditions: Conditions) => void): this {
		return this.pushRelationExists("or", relation, fn, true)
	}

	private pushRelationExists(connector: "and" | "or", relation: string, fn: ((conditions: Conditions) => void) | undefined, negate: boolean): this {
		const exists = this.relationExistsSql(relation, fn)
		const fragment = negate ? sql`not (${exists})` : exists
		;(this.conditions as unknown as { push: (c: "and" | "or", s: SQL) => void }).push(connector, fragment)
		return this
	}

	private relationExistsSql(relation: string, fn?: (conditions: Conditions) => void): SQL {
		const rel = this.model.ir.relations.find((entry) => entry.name === relation)
		if (rel === undefined) throw new UnknownRelationError(this.model.name, relation)
		const handle = this.registry.get(rel.target)
		if (handle === undefined) throw new Error(`relation "${relation}" targets unknown model "${rel.target}"`)
		const targetIR = handle.ir
		const inner = new Conditions(() => new Map(allColumns(targetIR).map((f) => [f.name, f.kind])), targetIR.name)
		if (fn !== undefined) fn(inner)
		const innerSql = inner.build()
		const suffix = innerSql === undefined ? sql`` : sql` and ${innerSql}`

		if (rel.kind === "belongsTo") {
			const fk = `${relation}Id`
			const targetPk = primaryKeyField(targetIR).name
			return sql`exists (select 1 from ${sql.identifier(targetIR.name)} where ${sql.identifier(targetIR.name)}.${sql.identifier(targetPk)} = ${sql.identifier(this.model.ir.name)}.${sql.identifier(fk)}${suffix})`
		}
		if (rel.kind === "belongsToMany") {
			const through = rel.through
			if (through === undefined) throw new Error(`belongsToMany relation "${relation}" has no join model`)
			const sourceFk = `${singular(this.model.ir.name)}Id`
			const targetFk = `${singular(rel.target)}Id`
			const targetPk = primaryKeyField(targetIR).name
			return sql`exists (select 1 from ${sql.identifier(through)} join ${sql.identifier(targetIR.name)} on ${sql.identifier(targetIR.name)}.${sql.identifier(targetPk)} = ${sql.identifier(through)}.${sql.identifier(targetFk)} where ${sql.identifier(through)}.${sql.identifier(sourceFk)} = ${sql.identifier(this.model.ir.name)}.${sql.identifier(primaryKeyField(this.model.ir).name)}${suffix})`
		}
		const fk = `${singular(this.model.ir.name)}Id`
		const targetPk = primaryKeyField(targetIR).name
		return sql`exists (select 1 from ${sql.identifier(targetIR.name)} where ${sql.identifier(targetIR.name)}.${sql.identifier(fk)} = ${sql.identifier(this.model.ir.name)}.${sql.identifier(primaryKeyField(this.model.ir).name)}${suffix})`
	}

	/**
	 * Add ORDER BY clauses. Accepts a record or array of field/direction pairs.
	 *
	 * @param spec - e.g. `{ createdAt: "desc" }` or `[["createdAt", "desc"]]`.
	 * @returns `this` for chaining.
	 */
	orderBy(spec: OrderSpec): this {
		const entries = Array.isArray(spec) ? spec : Object.entries(spec)
		for (const [field, dir] of entries) {
			this.assertField(field)
			this.orders.push([field, dir === "desc" ? "desc" : "asc"])
		}
		return this
	}

	/** Order by `field` descending (defaults to `createdAt`). */
	latest(field = "createdAt"): this {
		return this.orderBy({ [field]: "desc" })
	}

	/** Order by `field` ascending (defaults to `createdAt`). */
	oldest(field = "createdAt"): this {
		return this.orderBy({ [field]: "asc" })
	}

	/** Clear existing orders, then apply `spec` (if any). */
	reorder(spec?: OrderSpec): this {
		this.orders.length = 0
		return spec === undefined ? this : this.orderBy(spec)
	}

	/** Order randomly (not for large tables). */
	inRandomOrder(): this {
		this.orders.length = 0
		this.randomOrder = true
		return this
	}

	/** SELECT DISTINCT. */
	distinct(): this {
		this.isDistinct = true
		return this
	}

	/**
	 * Restrict the returned columns to the given fields (projection).
	 *
	 * @param fields - The field names to select.
	 * @returns `this` for chaining.
	 */
	select(...fields: string[]): this {
		for (const field of fields) this.assertField(field)
		this.selected = [...fields]
		return this
	}

	/** Append fields to the projection. */
	addSelect(...fields: string[]): this {
		for (const field of fields) this.assertField(field)
		this.selected = [...(this.selected ?? allColumns(this.model.ir).map((f) => f.name)), ...fields]
		return this
	}

	/**
	 * Add a LEFT JOIN onto a relation.
	 *
	 * @param relation - The relation name to join.
	 * @returns `this` for chaining.
	 */
	join(relation: string): this {
		this.assertRelation(relation)
		if (!this.joins.includes(relation)) this.joins.push(relation)
		return this
	}

	/**
	 * Add GROUP BY clauses (for aggregate queries).
	 *
	 * @param fields - The field names to group by.
	 * @returns `this` for chaining.
	 */
	groupBy(...fields: string[]): this {
		for (const field of fields) this.assertField(field)
		this.groups.push(...fields)
		return this
	}

	/**
	 * Add a HAVING condition (filters an aggregate query's groups).
	 *
	 * @param field - The field name to filter on.
	 * @param operator - The comparison operator.
	 * @param value - The value to compare against.
	 * @returns `this` for chaining.
	 */
	having(field: string, operator: WhereOperator, value: unknown): this {
		this.havings.where(field, operator, value)
		return this
	}

	/**
	 * Eager-load relations onto each returned row.
	 *
	 * @param relations - The relation names (or dotted paths) to load.
	 * @returns `this` for chaining.
	 */
	with(...relations: string[]): this {
		for (const relation of relations) this.assertRelation(relation)
		this.withs.push(...relations)
		return this
	}

	/**
	 * Attach a `<relation>Count` aggregate to each returned row.
	 *
	 * @param relations - The relation names to count.
	 * @returns `this` for chaining.
	 */
	withCount(...relations: string[]): this {
		for (const relation of relations) this.assertRelation(relation)
		this.withCounts.push(...relations)
		return this
	}

	/**
	 * Attach a `<relation>Exists` boolean to each returned row.
	 *
	 * @param relations - The relation names to check.
	 * @returns `this` for chaining.
	 */
	withExists(...relations: string[]): this {
		for (const relation of relations) this.assertRelation(relation)
		this.withExistsList.push(...relations)
		return this
	}

	/** Attach a `<relation><Fn>` aggregate over `column` to each row. */
	withAggregate(relation: string, mode: "sum" | "avg" | "min" | "max", column: string): this {
		this.assertRelation(relation)
		this.withAggregates.push({ relation, mode, column })
		return this
	}

	/** Attach `<relation>Sum`. */
	withSum(relation: string, column: string): this {
		return this.withAggregate(relation, "sum", column)
	}

	/** Attach `<relation>Avg`. */
	withAvg(relation: string, column: string): this {
		return this.withAggregate(relation, "avg", column)
	}

	/** Attach `<relation>Min`. */
	withMin(relation: string, column: string): this {
		return this.withAggregate(relation, "min", column)
	}

	/** Attach `<relation>Max`. */
	withMax(relation: string, column: string): this {
		return this.withAggregate(relation, "max", column)
	}

	/**
	 * Include soft-deleted rows in the result.
	 *
	 * @returns `this` for chaining.
	 */
	withTrashed(): this {
		this.includeTrashed = true
		return this
	}

	/** Only soft-deleted rows. */
	onlyTrashed(): this {
		this.onlyTrashedOnly = true
		return this
	}

	/**
	 * Set the maximum number of rows to return.
	 *
	 * @param count - Row limit.
	 * @returns `this` for chaining.
	 */
	limit(count: number): this {
		this.limitValue = count
		return this
	}

	/** Alias of `limit` (Eloquent `take`). */
	take(count: number): this {
		return this.limit(count)
	}

	/**
	 * Skip the first N rows (used with `limit` for manual pagination).
	 *
	 * @param count - Row offset.
	 * @returns `this` for chaining.
	 */
	offset(count: number): this {
		this.offsetValue = count
		return this
	}

	/** Alias of `offset` (Eloquent `skip`). */
	skip(count: number): this {
		return this.offset(count)
	}

	/**
	 * Run a side-effect against this builder and return it (debugging/tuning).
	 *
	 * @param fn - Receives the builder.
	 */
	tap(fn: (query: this) => void): this {
		fn(this)
		return this
	}

	/** Run a registered local scope (see `defineModel`'s `scopes` option). */
	scope(name: string, ...args: unknown[]): this {
		const scope = this.model.compiled?.scopes?.[name] as
			| ((query: QueryBuilder, ...scopeArgs: unknown[]) => void)
			| undefined
		if (scope === undefined) throw new Error(`unknown scope "${name}" on model "${this.model.name}"`)
		scope(this, ...args)
		return this
	}

	// -----------------------------------------------------------------------
	// Terminal operations
	// -----------------------------------------------------------------------

	/**
	 * Execute the query and return all matching rows (hydrated and decorated).
	 *
	 * @returns An array of hydrated `T` rows.
	 */
	async all(): Promise<T[]> {
		this.applyScopes()
		const raws = this.db.allQuery<Row>(this.buildSelect())
		const rows = raws.map((raw) => hydrateRow(this.model.ir, raw))
		return (await this.decorate(rows)) as T[]
	}

	/**
	 * Execute the query and return only the first matching row.
	 *
	 * @returns The first row, or `null` when nothing matches.
	 */
	async first(): Promise<T | null> {
		this.limitValue = 1
		const rows = await this.all()
		return (rows[0] ?? null) as T | null
	}

	/** First row, or throw `ModelNotFoundError`. */
	async firstOrFail(): Promise<T> {
		const row = await this.first()
		if (row === null) throw new ModelNotFoundError(this.model.name, "first")
		return row
	}

	/** Exactly one row, or throw (`ModelNotFoundError` / `MultipleRecordsFoundError`). */
	async sole(): Promise<T> {
		this.limitValue = 2
		const rows = await this.all()
		if (rows.length === 0) throw new ModelNotFoundError(this.model.name, "sole")
		if (rows.length > 1) throw new MultipleRecordsFoundError(this.model.name, rows.length)
		return rows[0]!
	}

	/** Whether any row matches. */
	async exists(): Promise<boolean> {
		this.applyScopes()
		const query = sql`select 1 as "x" from ${sql.identifier(this.model.ir.name)}${this.buildJoins()}${this.buildWhere()} limit 1`
		return this.db.allQuery<Row>(query).length > 0
	}

	/** Whether no row matches. */
	async doesntExist(): Promise<boolean> {
		return !(await this.exists())
	}

	/**
	 * Count the rows matching the query.
	 *
	 * @returns The number of matching rows.
	 */
	async count(): Promise<number> {
		this.applyScopes()
		const query = sql`select count(*) as "c" from ${sql.identifier(this.model.ir.name)}${this.buildJoins()}${this.buildWhere()}`
		const rows = this.db.allQuery<{ c: number | bigint | null }>(query)
		return Number(rows[0]?.c ?? 0)
	}

	/** Alias of `count`. */
	async size(): Promise<number> {
		return this.count()
	}

	/**
	 * Aggregate a numeric field over the matching rows.
	 *
	 * @param fn - The aggregate function (`sum` | `avg` | `min` | `max`).
	 * @param field - The field to aggregate.
	 * @returns The aggregate, or `null` when there are no rows.
	 */
	private async aggregate(fn: "sum" | "avg" | "min" | "max", field: string): Promise<number | null> {
		this.applyScopes()
		this.assertField(field)
		const query = sql`select ${sql.raw(fn)}(${sql.identifier(field)}) as "v" from ${sql.identifier(this.model.ir.name)}${this.buildJoins()}${this.buildWhere()}`
		const rows = this.db.allQuery<{ v: number | null }>(query)
		const value = rows[0]?.v
		return value === null || value === undefined ? null : Number(value)
	}

	/** Sum a numeric field over the matching rows (`0` when no rows). */
	sum(field: string): Promise<number> {
		return this.aggregate("sum", field).then((value) => value ?? 0)
	}
	/** Average a numeric field over the matching rows (`0` when no rows). */
	avg(field: string): Promise<number> {
		return this.aggregate("avg", field).then((value) => value ?? 0)
	}
	/** Minimum of a numeric field over the matching rows. */
	min(field: string): Promise<number | null> {
		return this.aggregate("min", field)
	}
	/** Maximum of a numeric field over the matching rows. */
	max(field: string): Promise<number | null> {
		return this.aggregate("max", field)
	}

	/**
	 * Extract a single column's values from the matching rows.
	 *
	 * @param field - The field to pluck.
	 * @returns The decoded values (nulls included).
	 */
	async pluck(field: string): Promise<unknown[]> {
		this.applyScopes()
		const kind = this.assertField(field)
		const query = sql`select ${sql.identifier(field)} as "v" from ${sql.identifier(this.model.ir.name)}${this.buildJoins()}${this.buildWhere()}${this.buildOrder()}${this.buildLimitOffset()}`
		return this.db.allQuery<{ v: unknown }>(query).map((row) => (kind === undefined ? row.v : decodeValue(kind, row.v)))
	}

	/** The first value of `field`, or `null`. */
	async value(field: string): Promise<unknown> {
		const values = await this.pluck(field)
		return values[0] ?? null
	}

	/** Increment a numeric column on all matching rows. */
	async increment(field: string, amount = 1): Promise<number> {
		return this.adjust(field, amount)
	}

	/** Decrement a numeric column on all matching rows. */
	async decrement(field: string, amount = 1): Promise<number> {
		return this.adjust(field, -amount)
	}

	private async adjust(field: string, amount: number): Promise<number> {
		this.applyScopes()
		this.assertField(field)
		const query = sql`update ${sql.identifier(this.model.ir.name)} set ${sql.identifier(field)} = coalesce(${sql.identifier(field)}, 0) + ${amount}${this.buildWhere()}`
		this.db.runQuery(query)
		return this.db.changes()
	}

	/**
	 * Execute the query with 1-based pagination.
	 *
	 * @param page - The page number (default `1`, coerced to ≥ 1).
	 * @param perPage - Rows per page (default `20`).
	 * @returns A `Paginated<T>` result.
	 */
	async page(page = 1, perPage = 20): Promise<Paginated<T>> {
		const total = await this.count()
		this.limitValue = perPage
		this.offsetValue = (Math.max(1, page) - 1) * perPage
		const data = await this.all()
		return {
			data,
			total,
			page: Math.max(1, page),
			lastPage: Math.max(1, Math.ceil(total / perPage)),
		}
	}

	/**
	 * Fetch a single page without a `COUNT(*)` (Eloquent `simplePaginate`).
	 *
	 * Fetches `perPage + 1` rows to determine `hasMore`.
	 *
	 * @param page - The page number (1-based).
	 * @param perPage - Rows per page.
	 */
	async simplePaginate(page = 1, perPage = 20): Promise<SimplePaginated<T>> {
		const safePage = Math.max(1, page)
		this.limitValue = perPage + 1
		this.offsetValue = (safePage - 1) * perPage
		const rows = await this.all()
		const hasMore = rows.length > perPage
		return {
			data: hasMore ? rows.slice(0, perPage) : rows,
			page: safePage,
			perPage,
			hasMore,
		}
	}

	/**
	 * Keyset pagination over the primary key (opaque cursors, no `COUNT(*)`).
	 *
	 * @param perPage - Rows per page.
	 * @param cursor - A cursor returned by a previous call.
	 */
	async cursorPaginate(perPage = 20, cursor?: string): Promise<CursorPaginated<T>> {
		const pk = primaryKeyField(this.model.ir)
		const decoded = cursor === undefined || cursor.length === 0 ? undefined : decodeCursor(cursor)
		const direction = decoded?.direction === "prev" ? "desc" : "asc"
		const builder = this as unknown as QueryBuilder
		builder.reorder([[pk.name, direction]])
		if (decoded !== undefined) {
			this.conditions.where(pk.name, direction === "asc" ? ">" : "<", decoded.value)
		}
		this.limitValue = perPage + 1
		const rows = await this.all()
		const hasMore = rows.length > perPage
		const page = hasMore ? rows.slice(0, perPage) : rows
		const ordered = decoded?.direction === "prev" ? page.reverse() : page
		const firstRow = ordered[0]
		const lastRow = ordered[ordered.length - 1]
		const nextCursor = hasMore && lastRow ? encodeCursor({ value: lastRow[pk.name], direction: "next" }) : null
		const prevCursor = firstRow ? encodeCursor({ value: firstRow[pk.name], direction: "prev" }) : null
		return {
			data: ordered as T[],
			perPage,
			nextCursor,
			prevCursor,
			hasMore,
		}
	}

	/**
	 * Iterate matching rows in fixed-size chunks.
	 *
	 * @param size - Chunk size.
	 * @param fn - Receives each chunk; return `false` to stop early.
	 */
	async chunk(size: number, fn: (rows: T[]) => boolean | void): Promise<void> {
		let page = 1
		for (;;) {
			this.limitValue = size
			this.offsetValue = (page - 1) * size
			const rows = await this.all()
			if (rows.length === 0) return
			if (fn(rows) === false) return
			if (rows.length < size) return
			page += 1
		}
	}

	/**
	 * Iterate matching rows chunked by primary key (stable under inserts).
	 *
	 * @param size - Chunk size.
	 * @param fn - Receives each chunk; return `false` to stop early.
	 */
	async chunkById(size: number, fn: (rows: T[]) => boolean | void): Promise<void> {
		const pk = primaryKeyField(this.model.ir)
		if (this.orders.length === 0) this.orderBy({ [pk.name]: "asc" })
		let last: unknown
		for (;;) {
			if (last !== undefined) this.conditions.where(pk.name, ">", last)
			this.limitValue = size
			const rows = await this.all()
			if (rows.length === 0) return
			if (fn(rows) === false) return
			last = rows[rows.length - 1]![pk.name]
			if (rows.length < size) return
		}
	}

	/**
	 * Lazily iterate every matching row (async generator).
	 *
	 * @param size - Fetch size per round trip.
	 */
	async *cursor(size = 100): AsyncGenerator<T, void, unknown> {
		const pk = primaryKeyField(this.model.ir)
		if (this.orders.length === 0) this.orderBy({ [pk.name]: "asc" })
		let last: unknown
		for (;;) {
			if (last !== undefined) this.conditions.where(pk.name, ">", last)
			this.limitValue = size
			const rows = await this.all()
			if (rows.length === 0) return
			for (const row of rows) yield row
			last = rows[rows.length - 1]![pk.name]
			if (rows.length < size) return
		}
	}

	/** Alias of `cursor` (Eloquent `lazy`). */
	lazy(size = 100): AsyncGenerator<T, void, unknown> {
		return this.cursor(size)
	}

	/**
	 * Delete the rows matching the query.
	 *
	 * Respects the model's `softDelete` option (a soft delete updates the
	 * `deletedAt` column instead of removing the row).
	 *
	 * @returns The number of affected rows.
	 */
	async delete(): Promise<number> {
		this.applyScopes()
		if (this.model.ir.options.softDelete && !this.forceDeleteRequested) {
			const query = sql`update ${sql.identifier(this.model.ir.name)} set ${sql.identifier(SOFT_DELETE_FIELD)} = ${Date.now()}${this.buildWhere()}`
			this.db.runQuery(query)
			return this.db.changes()
		}
		const query = sql`delete from ${sql.identifier(this.model.ir.name)}${this.buildWhere()}`
		this.db.runQuery(query)
		return this.db.changes()
	}

	/** Force a hard delete regardless of soft-delete settings. */
	forceDelete(): this {
		this.forceDeleteRequested = true
		return this
	}

	// -----------------------------------------------------------------------
	// SQL construction
	// -----------------------------------------------------------------------

	private randomOrder = false
	private isDistinct = false
	private onlyTrashedOnly = false
	private forceDeleteRequested = false

	private columns(): Map<string, FieldKind> {
		return new Map(allColumns(this.model.ir).map((field) => [field.name, field.kind]))
	}

	private assertField(field: string): FieldKind {
		const kind = this.columns().get(field)
		if (kind === undefined) throw new UnknownFieldError(this.model.name, field)
		return kind
	}

	private assertRelation(relation: string): void {
		const head = relation.split(".")[0] ?? relation
		if (!this.model.ir.relations.some((rel) => rel.name === head)) {
			throw new UnknownRelationError(this.model.name, head)
		}
	}

	private buildWhere(): SQL {
		const parts: SQL[] = []
		const { options } = this.model.ir
		if (options.softDelete) {
			if (this.onlyTrashedOnly) parts.push(sql`${sql.identifier(SOFT_DELETE_FIELD)} is not null`)
			else if (!this.includeTrashed) parts.push(sql`${sql.identifier(SOFT_DELETE_FIELD)} is null`)
		}
		if (options.tenantField !== undefined && this.ctx.tenantId !== undefined) {
			parts.push(sql`${sql.identifier(options.tenantField)} = ${this.ctx.tenantId}`)
		}
		const built = this.conditions.build()
		if (built !== undefined) parts.push(built)
		if (parts.length === 0) return sql``
		return sql` where ${sql.join(parts, sql` and `)}`
	}

	private relationJoin(relation: string): RelationJoin {
		const rel = this.model.ir.relations.find((entry) => entry.name === relation)
		if (rel === undefined) throw new UnknownRelationError(this.model.name, relation)
		const handle = this.registry.get(rel.target)
		if (handle === undefined) throw new Error(`relation "${relation}" targets unknown model "${rel.target}"`)
		const targetIR = handle.ir
		if (rel.kind === "belongsTo") {
			return {
				rel,
				targetIR,
				sourceColumn: `${relation}Id`,
				targetColumn: primaryKeyField(targetIR).name,
			}
		}
		return {
			rel,
			targetIR,
			sourceColumn: primaryKeyField(this.model.ir).name,
			targetColumn: `${singular(this.model.ir.name)}Id`,
		}
	}

	private buildJoins(): SQL {
		if (this.joins.length === 0) return sql``
		const fragments: SQL[] = []
		for (const relation of this.joins) {
			const join = this.relationJoin(relation)
			fragments.push(
				sql` left join ${sql.identifier(join.targetIR.name)} on ${sql.identifier(join.targetIR.name)}.${sql.identifier(join.targetColumn)} = ${sql.identifier(this.model.ir.name)}.${sql.identifier(join.sourceColumn)}`,
			)
		}
		return sql.join(fragments, sql``)
	}

	private buildOrder(): SQL {
		if (this.randomOrder) return sql` order by random()`
		if (this.orders.length === 0) return sql``
		return sql` order by ${sql.join(
			this.orders.map(([field, dir]) => sql`${sql.identifier(field)} ${sql.raw(dir)}`),
			sql`, `,
		)}`
	}

	private buildLimitOffset(): SQL {
		const limit = this.limitValue !== undefined ? sql` limit ${this.limitValue}` : sql``
		const offset = this.offsetValue !== undefined ? sql` offset ${this.offsetValue}` : sql``
		return sql`${limit}${offset}`
	}

	private buildSelect(): SQL {
		const selectFrom = sql` from ${sql.identifier(this.model.ir.name)}`
		const distinct = this.isDistinct ? sql`distinct ` : sql``
		// When joins are present, project only the base table's columns (qualified)
		// so a joined table's same-named columns (e.g. `id`) cannot overwrite the
		// base row. Reading joined columns requires an explicit `select(...)`.
		const projection =
			this.selected !== undefined && this.selected.length > 0
				? sql`select ${distinct}${sql.join(this.selected.map((f) => sql.identifier(f)), sql`, `)}`
				: this.joins.length > 0
					? sql`select ${distinct}${sql.identifier(this.model.ir.name)}.*`
					: sql`select ${distinct}*`
		const joins = this.buildJoins()
		const where = this.buildWhere()
		const group = this.groups.length > 0 ? sql` group by ${sql.join(this.groups.map((g) => sql.identifier(g)), sql`, `)}` : sql``
		const havingSql = this.havings.build()
		const having = havingSql !== undefined ? sql` having ${havingSql}` : sql``
		const order = this.buildOrder()
		const limitOffset = this.buildLimitOffset()
		return sql`${projection}${selectFrom}${joins}${where}${group}${having}${order}${limitOffset}`
	}

	// -----------------------------------------------------------------------
	// Result decoration (instance methods, relations, counts, aggregates)
	// -----------------------------------------------------------------------

	private async decorate(rows: Row[]): Promise<Row[]> {
		const compiled = this.model.compiled
		const sources = (compiled as unknown as Record<symbol, unknown> | undefined)?.[HOOK_SOURCES] as
			| ModelHooks[]
			| undefined
		if (sources !== undefined && sources.length > 0) {
			for (const row of rows) {
				for (const source of sources) {
					if (source.onRetrieved !== undefined) await source.onRetrieved(row, { session: this.ctx.session })
				}
			}
		}
		for (const row of rows) this.attach(row)
		if (this.withs.length > 0) await loadRelations(this.db, this.registry, this.model.ir, rows, this.withs, this.ctx)
		for (const relation of this.withCounts) {
			await attachRelationAggregate(this.db, this.registry, this.model.ir, rows, relation, "count", undefined, this.ctx)
		}
		for (const relation of this.withExistsList) {
			await attachRelationAggregate(this.db, this.registry, this.model.ir, rows, relation, "exists", undefined, this.ctx)
		}
		for (const aggregate of this.withAggregates) {
			await attachRelationAggregate(this.db, this.registry, this.model.ir, rows, aggregate.relation, aggregate.mode, aggregate.column, this.ctx)
		}
		return rows
	}

	private attach(row: Row): void {
		const snapshot = { ...row }
		const hidden = new Set<string>()
		const visible = new Set<string>()
		const methods = this.instanceMethods(row, snapshot)
		attachInstance(row, methods, snapshot, hidden, visible, this.model.compiled)
	}

	private instanceMethods(row: Row, snapshot: Row): InstanceMethods {
		const pk = primaryKeyField(this.model.ir).name
		const id = row[pk]
		const model = this.model
		const registry = this.registry
		const db = this.db
		const ctx = this.ctx
		const reload = async (): Promise<InstanceRow> => {
			const fresh = await fetchById(db, registry, model.ir, id)
			if (fresh === null) throw new ModelNotFoundError(model.name, id)
			Object.assign(row, fresh)
			return row as InstanceRow
		}
		return {
			update: async (data: Row) => {
				const updated = await updateModel(db, registry, model.ir, id, applySetters(model, data), ctx)
				return updated as InstanceRow
			},
			save: async () => {
				const dirty = diff(row, snapshot)
				if (Object.keys(dirty).length === 0) return row as InstanceRow
				const updated = await updateModel(db, registry, model.ir, id, dirty, ctx)
				Object.assign(row, updated)
				return row as InstanceRow
			},
			refresh: reload,
			delete: async () => {
				await deleteModel(db, model.ir, id, ctx, this.includeTrashed, false)
			},
			forceDelete: async () => {
				await deleteModel(db, model.ir, id, ctx, this.includeTrashed, true)
			},
			restore: async () => {
				await restoreModel(db, model.ir, id, ctx)
			},
			replicate: (except: string[] = []) => {
				const copy: Row = { ...row }
				const skip = new Set([pk, "createdAt", "updatedAt", SOFT_DELETE_FIELD, ...except])
				for (const key of Object.keys(copy)) if (skip.has(key)) delete copy[key]
				const sources = (model.compiled as unknown as Record<symbol, unknown> | undefined)?.[HOOK_SOURCES] as
					| ModelHooks[]
					| undefined
				if (sources !== undefined) {
					for (const source of sources) {
						if (source.onReplicating !== undefined) void source.onReplicating(copy, { session: ctx.session })
					}
				}
				return copy
			},
			fill: (data: Row) => {
				Object.assign(row, data)
				return row as InstanceRow
			},
			isDirty: (fields?: string[]) => {
				const keys = fields ?? Object.keys(row)
				return keys.some((key) => !sameValue(row[key], snapshot[key]))
			},
			isClean: () => !Object.keys(row).some((key) => !sameValue(row[key], snapshot[key])),
			getDirty: () => diff(row, snapshot),
			getOriginal: (field?: string) => (field === undefined ? { ...snapshot } : snapshot[field]),
			makeHidden: (...fields: string[]) => {
				void fields
				return row as InstanceRow
			},
			makeVisible: (...fields: string[]) => {
				void fields
				return row as InstanceRow
			},
			toJSON: () => (row.toJSON as () => Row)(),
			toArray: () => (row.toArray as () => Row)(),
			relation: (name: string) =>
				createRelationHandle({ db, registry, ir: model.ir, parentId: id, relation: name, ctx }),
		}
	}
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sameValue(left: unknown, right: unknown): boolean {
	if (left instanceof Date && right instanceof Date) return left.getTime() === right.getTime()
	return left === right
}

function diff(row: Row, snapshot: Row): Row {
	const out: Row = {}
	for (const key of Object.keys(row)) {
		if (typeof row[key] === "function") continue
		if (!sameValue(row[key], snapshot[key])) out[key] = row[key]
	}
	return out
}

function applySetters(model: ModelHandle, data: Row): Row {
	const attributes = model.compiled?.attributes
	if (attributes === undefined) return data
	const out: Row = { ...data }
	for (const [key, attribute] of Object.entries(attributes)) {
		if (attribute.set !== undefined && key in data) attribute.set(data[key], out)
	}
	return out
}

interface CursorPayload {
	value: unknown
	direction: "next" | "prev"
}

function encodeCursor(payload: CursorPayload): string {
	return Buffer.from(JSON.stringify(payload)).toString("base64url")
}

function decodeCursor(token: string): CursorPayload {
	try {
		return JSON.parse(Buffer.from(token, "base64url").toString("utf8")) as CursorPayload
	} catch {
		throw new Error(`invalid cursor: "${token}"`)
	}
}

// ---------------------------------------------------------------------------
// Write helpers shared with the model runtime
// ---------------------------------------------------------------------------

/**
 * Persist field changes to a single row, returning the updated row.
 *
 * Shared by the model runtime (`Model.update`), the generated REST `update`
 * route, and the row instance method (`row.update`). Fields are validated
 * against the IR; timestamps and audit columns are maintained when the model
 * opts in. When no fields are provided the row is fetched and returned.
 *
 * @param db - The underlying database.
 * @param registry - The registered-model lookup (used to fetch the row).
 * @param ir - The model IR.
 * @param id - The primary-key value of the row to update.
 * @param data - The field/value map to apply.
 * @param ctx - Tenant/session context (applies `updatedBy` when auditing).
 * @returns The updated (re-fetched) row.
 */
export async function updateModel(
	db: KwivaDatabase,
	registry: Registry,
	ir: ModelIR,
	id: unknown,
	data: Row,
	ctx: QueryContext,
): Promise<Row> {
	const pk = primaryKeyField(ir).name
	const handle = registry.get(ir.name)
	if (handle === undefined) throw new Error(`unknown model "${ir.name}"`)
	const updates: SQL[] = []
	const kinds = new Map(allColumns(ir).map((field) => [field.name, field.kind]))
	for (const [key, value] of Object.entries(data)) {
		if (typeof value === "function") continue
		const kind = kinds.get(key)
		if (kind === undefined) throw new UnknownFieldError(ir.name, key)
		updates.push(sql`${sql.identifier(key)} = ${encodeValue(kind, value)}`)
	}
	if (ir.options.timestamps) updates.push(sql`${sql.identifier("updatedAt")} = ${Date.now()}`)
	if (ir.options.audit && ctx.session?.userId !== undefined) {
		updates.push(sql`${sql.identifier("updatedBy")} = ${ctx.session.userId}`)
	}
	if (updates.length === 0) {
		const row = await fetchById(db, registry, ir, id)
		if (row === null) throw new ModelNotFoundError(ir.name, id)
		return row
	}
	db.runQuery(sql`update ${sql.identifier(ir.name)} set ${sql.join(updates, sql`, `)} where ${sql.identifier(pk)} = ${id}`)
	const row = await fetchById(db, registry, ir, id)
	if (row === null) throw new ModelNotFoundError(ir.name, id)
	return row
}

/** Fetch a raw row by primary key and hydrate it. */
async function fetchById(
	db: KwivaDatabase,
	registry: Registry,
	ir: ModelIR,
	id: unknown,
): Promise<Row | null> {
	void registry
	const pk = primaryKeyField(ir).name
	const rows = db.allQuery<Row>(
		sql`select * from ${sql.identifier(ir.name)} where ${sql.identifier(pk)} = ${id}`,
	)
	const raw = rows[0]
	if (raw === undefined) return null
	return hydrateRow(ir, raw)
}

/**
 * Delete a row by primary key, honoring the model's delete semantics.
 *
 * For soft-delete models this stamps `deletedAt` instead of removing the row;
 * otherwise the row is hard-deleted. `force` bypasses soft-delete.
 *
 * @param db - The underlying database.
 * @param ir - The model IR.
 * @param id - The primary-key value of the row to delete.
 * @param ctx - Tenant/session context (reserved).
 * @param includeTrashed - Reserved for parity with older call signatures.
 * @param force - When `true`, always hard-delete.
 */
export async function deleteModel(
	db: KwivaDatabase,
	ir: ModelIR,
	id: unknown,
	ctx: QueryContext,
	includeTrashed: boolean,
	force = false,
): Promise<void> {
	const pk = primaryKeyField(ir).name
	void includeTrashed
	void ctx
	if (ir.options.softDelete && !force) {
		db.runQuery(
			sql`update ${sql.identifier(ir.name)} set ${sql.identifier(SOFT_DELETE_FIELD)} = ${Date.now()} where ${sql.identifier(pk)} = ${id}`,
		)
		return
	}
	db.runQuery(sql`delete from ${sql.identifier(ir.name)} where ${sql.identifier(pk)} = ${id}`)
}

/**
 * Restore a soft-deleted row (clears `deletedAt`).
 *
 * @param db - The underlying database.
 * @param ir - The model IR.
 * @param id - The primary-key value of the row to restore.
 * @param ctx - Tenant/session context (reserved).
 */
export async function restoreModel(
	db: KwivaDatabase,
	ir: ModelIR,
	id: unknown,
	ctx: QueryContext,
): Promise<void> {
	void ctx
	if (!ir.options.softDelete) return
	const pk = primaryKeyField(ir).name
	db.runQuery(
		sql`update ${sql.identifier(ir.name)} set ${sql.identifier(SOFT_DELETE_FIELD)} = null where ${sql.identifier(pk)} = ${id}`,
	)
}

// ---------------------------------------------------------------------------
// Relation eager-loading
// ---------------------------------------------------------------------------

function idsOf(rows: Row[], column: string): unknown[] {
	const seen = new Set<unknown>()
	const out: unknown[] = []
	for (const row of rows) {
		const value = row[column]
		if (value === undefined || value === null) continue
		if (seen.has(value)) continue
		seen.add(value)
		out.push(value)
	}
	return out
}

function inClause(column: string, values: unknown[]): SQL {
	return sql`${sql.identifier(column)} in (${sql.join(values.map((v) => sql`${v}`), sql`, `)})`
}

function fetchChildRows(
	db: KwivaDatabase,
	registry: Registry,
	targetName: string,
	column: string,
	values: unknown[],
	ctx: QueryContext,
): Promise<Row[]> {
	if (values.length === 0) return Promise.resolve([])
	const handle = registry.get(targetName)
	if (handle === undefined) throw new Error(`unknown model "${targetName}"`)
	// Route through a fresh QueryBuilder so the target model's soft-delete,
	// global scopes, and tenant scoping all apply (they would be bypassed by a
	// raw `select *`).
	const query = new QueryBuilder<InstanceRow>(handle, registry, db, ctx, false, [
		...(handle.globalScopes ?? []),
	])
	query.where(column, "in", values)
	return query.all() as unknown as Promise<Row[]>
}

async function loadRelations(
	db: KwivaDatabase,
	registry: Registry,
	ir: ModelIR,
	rows: Row[],
	paths: string[],
	ctx: QueryContext,
): Promise<void> {
	if (rows.length === 0) return
	for (const path of paths) {
		const [head, ...rest] = path.split(".")
		if (head === undefined || head.length === 0) continue
		const loaded = await loadOne(db, registry, ir, rows, head, ctx)
		if (rest.length > 0) {
			const childPath = rest.join(".")
			for (const childRows of loaded.values()) {
				await loadRelations(db, registry, childModelIR(registry, ir, head), childRows, [childPath], ctx)
			}
		}
	}
}

function childModelIR(registry: Registry, ir: ModelIR, relation: string): ModelIR {
	const rel = ir.relations.find((entry) => entry.name === relation)
	if (rel === undefined) throw new UnknownRelationError(ir.name, relation)
	const handle = registry.get(rel.target)
	if (handle === undefined) throw new Error(`relation "${relation}" targets unknown model "${rel.target}"`)
	return handle.ir
}

/** Load a single relation, attaching results to `rows`. Returns parentValue → children. */
async function loadOne(
	db: KwivaDatabase,
	registry: Registry,
	ir: ModelIR,
	rows: Row[],
	relation: string,
	ctx: QueryContext,
): Promise<Map<unknown, Row[]>> {
	const rel = ir.relations.find((entry) => entry.name === relation)
	if (rel === undefined) throw new UnknownRelationError(ir.name, relation)
	const sourcePk = primaryKeyField(ir).name

	if (rel.kind === "belongsTo") {
		const fk = `${relation}Id`
		const values = idsOf(rows, fk)
		const grouped = new Map<unknown, Row[]>()
		if (values.length > 0) {
			const targetPk = primaryKeyField(childModelIR(registry, ir, relation)).name
			const children = await fetchChildRows(db, registry, rel.target, targetPk, values, ctx)
			for (const child of children) grouped.set(child[targetPk], [child])
		}
		for (const row of rows) row[relation] = grouped.get(row[fk])?.[0] ?? null
		return grouped
	}

	if (rel.kind === "belongsToMany") {
		const through = rel.through
		if (through === undefined) throw new Error(`belongsToMany relation "${relation}" has no join model`)
		const targetPk = primaryKeyField(childModelIR(registry, ir, relation)).name
		const sourceFk = `${singular(ir.name)}Id`
		const targetFk = `${singular(rel.target)}Id`
		const parentIds = idsOf(rows, sourcePk)
		const grouped = new Map<unknown, Row[]>()
		if (parentIds.length > 0) {
			const links = await fetchChildRows(db, registry, through, sourceFk, parentIds, ctx)
			const targetIds = idsOf(links, targetFk)
			const children = await fetchChildRows(db, registry, rel.target, targetPk, targetIds, ctx)
			const byId = new Map(children.map((child) => [child[targetPk], child]))
			for (const link of links) {
				const parent = link[sourceFk]
				const child = byId.get(link[targetFk])
				if (child === undefined) continue
				const list = grouped.get(parent) ?? []
				list.push(child)
				grouped.set(parent, list)
			}
		}
		for (const row of rows) row[relation] = grouped.get(row[sourcePk]) ?? []
		return grouped
	}

	// hasMany / hasOne
	const fk = `${singular(ir.name)}Id`
	const parentIds = idsOf(rows, sourcePk)
	const grouped = new Map<unknown, Row[]>()
	if (parentIds.length > 0) {
		const children = await fetchChildRows(db, registry, rel.target, fk, parentIds, ctx)
		for (const child of children) {
			const parent = child[fk]
			const list = grouped.get(parent) ?? []
			list.push(child)
			grouped.set(parent, list)
		}
	}
	for (const row of rows) {
		const list = grouped.get(row[sourcePk]) ?? []
		row[relation] = rel.kind === "hasOne" ? (list[0] ?? null) : list
	}
	return grouped
}

type AggregateMode = "count" | "exists" | "sum" | "avg" | "min" | "max"

async function attachRelationAggregate(
	db: KwivaDatabase,
	registry: Registry,
	ir: ModelIR,
	rows: Row[],
	relation: string,
	mode: AggregateMode,
	column: string | undefined,
	ctx: QueryContext,
): Promise<void> {
	const rel = ir.relations.find((entry) => entry.name === relation)
	if (rel === undefined) throw new UnknownRelationError(ir.name, relation)
	const sourcePk = primaryKeyField(ir).name
	const parentIds = idsOf(rows, sourcePk)
	const targetIR = childModelIR(registry, ir, relation)
	const values = new Map<unknown, number>()
	const alias = mode === "count" ? `${relation}Count` : mode === "exists" ? `${relation}Exists` : `${relation}${mode[0]!.toUpperCase()}${mode.slice(1)}`
	const sqlFn = mode === "exists" || mode === "count" ? "count" : mode
	const columnExpr = column ?? primaryKeyField(targetIR).name

	// Enforce the target model's soft-delete + tenant scope on aggregate queries
	// (custom global scopes still apply only to full-row queries).
	const scope = (scoped: ModelIR, qualify?: string): SQL => {
		const parts: SQL[] = []
		const prefix = qualify === undefined ? sql`` : sql`${sql.identifier(qualify)}.`
		if (scoped.options.softDelete) parts.push(sql`${prefix}${sql.identifier(SOFT_DELETE_FIELD)} is null`)
		if (scoped.options.tenantField !== undefined && ctx.tenantId !== undefined) {
			parts.push(sql`${prefix}${sql.identifier(scoped.options.tenantField)} = ${ctx.tenantId}`)
		}
		return parts.length > 0 ? sql` and ${sql.join(parts, sql` and `)}` : sql``
	}

	const assign = (parent: unknown, raw: unknown): void => {
		if (mode === "exists") values.set(parent, Number(raw) > 0 ? 1 : 0)
		else values.set(parent, Number(raw))
	}

	if (parentIds.length > 0) {
		if (rel.kind === "belongsTo") {
			if (mode === "count" || mode === "exists") {
				for (const row of rows) assign(row[sourcePk], row[`${relation}Id`] == null ? 0 : 1)
			} else {
				const fks = idsOf(rows, `${relation}Id`)
				if (fks.length > 0) {
					const targetPk = primaryKeyField(targetIR).name
					const result = db.allQuery<{ k: unknown; v: unknown }>(
						sql`select ${sql.identifier(targetPk)} as "k", ${sql.raw(sqlFn)}(${sql.identifier(columnExpr)}) as "v" from ${sql.identifier(rel.target)} where ${inClause(targetPk, fks)}${scope(targetIR)} group by ${sql.identifier(targetPk)}`,
					)
					for (const entry of result) values.set(entry.k, Number(entry.v))
				}
			}
		} else if (rel.kind === "belongsToMany") {
			const through = rel.through
			if (through === undefined) throw new Error(`belongsToMany relation "${relation}" has no join model`)
			const throughIR = registry.get(through)?.ir
			const throughScope = throughIR === undefined ? sql`` : scope(throughIR, through)
			const sourceFk = `${singular(ir.name)}Id`
			const targetFk = `${singular(rel.target)}Id`
			if (mode === "count" || mode === "exists") {
				const result = db.allQuery<{ k: unknown; v: unknown }>(
					sql`select ${sql.identifier(sourceFk)} as "k", count(*) as "v" from ${sql.identifier(through)} where ${inClause(sourceFk, parentIds)}${throughScope} group by ${sql.identifier(sourceFk)}`,
				)
				for (const entry of result) assign(entry.k, entry.v)
			} else {
				const targetPk = primaryKeyField(targetIR).name
				const result = db.allQuery<{ k: unknown; v: unknown }>(
					sql`select ${sql.identifier(through)}.${sql.identifier(sourceFk)} as "k", ${sql.raw(sqlFn)}(${sql.identifier(targetIR.name)}.${sql.identifier(columnExpr)}) as "v" from ${sql.identifier(through)} join ${sql.identifier(rel.target)} on ${sql.identifier(targetIR.name)}.${sql.identifier(targetPk)} = ${sql.identifier(through)}.${sql.identifier(targetFk)} where ${inClause(`${through}.${sourceFk}`, parentIds)}${throughScope}${scope(targetIR, targetIR.name)} group by ${sql.identifier(through)}.${sql.identifier(sourceFk)}`,
				)
				for (const entry of result) values.set(entry.k, Number(entry.v))
			}
		} else {
			const fk = `${singular(ir.name)}Id`
			const result = db.allQuery<{ k: unknown; v: unknown }>(
				sql`select ${sql.identifier(fk)} as "k", ${sql.raw(sqlFn)}(${sql.identifier(columnExpr)}) as "v" from ${sql.identifier(rel.target)} where ${inClause(fk, parentIds)}${scope(targetIR)} group by ${sql.identifier(fk)}`,
			)
			for (const entry of result) assign(entry.k, entry.v)
		}
	}
	for (const row of rows) {
		if (mode === "exists") row[alias] = (values.get(row[sourcePk]) ?? 0) > 0 ? 1 : 0
		else row[alias] = values.get(row[sourcePk]) ?? 0
	}
}
