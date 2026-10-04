// `defineModel` — the runtime factory that binds the field DSL + IR to the
// database. See docs/framework/foundation/03-data-layer-models.md.
//
// App code imports only this; Drizzle/bun:sqlite stay behind @kwiva/data.

import { randomUUID } from "node:crypto"
import { ulid } from "ulid"
import {
	compileModel,
	resolveModelIR,
	type CompiledModel,
	type FieldBuilder,
	type FieldsApi,
	type FieldsFactory,
	type ModelHooks,
	type ModelIR,
	type ModelOptions,
	type RelationBuilder,
} from "@kwiva/schema"
import { sql } from "drizzle-orm"
import type { SQL } from "drizzle-orm"

import { db as defaultDb, type KwivaDatabase, type QueryContext } from "./db.js"
import { allColumns } from "./drizzle-adapter.js"
import {
	QueryBuilder,
	HOOK_SOURCES,
	UnknownFieldError,
	primaryKeyField,
	updateModel,
	deleteModel,
	restoreModel,
	type GlobalScope,
	type InstanceRow,
	type Registry,
	type Row,
} from "./query-builder.js"
import { ModelNotFoundError } from "./errors.js"
import { encodeValue } from "./sql-types.js"

export { ModelNotFoundError, MultipleRecordsFoundError, UnknownRelationError } from "./errors.js"

export type { GlobalScope } from "./query-builder.js"

/**
 * An observer: an object whose methods are lifecycle hooks. Observers run
 * alongside `options.hooks` and are useful for grouping side effects.
 *
 * @see DefineModelOptions.observers
 */
export type ModelObserver = ModelHooks

/**
 * Author-facing options accepted by `defineModel`.
 *
 * Extends the schema `ModelOptions` with data-runtime-only concepts (global
 * scopes, observers). These are never serialized into the model IR.
 *
 * @see ModelOptions
 * @see defineModel
 */
export interface DefineModelOptions extends ModelOptions {
	/** Scopes applied to every query on this model. */
	globalScopes?: GlobalScope[]
	/** Observers whose hook methods run alongside `hooks`. */
	observers?: ModelObserver[]
}

/**
 * Row type inferred from a `defineModel` fields factory.
 *
 * Scalar fields become their TS types (`v.string()` → `string`, etc.);
 * relation builders are stripped (relation typing lands with data hooks). An
 * implicit `id: string` is added when the factory doesn't declare one.
 *
 * @typeParam F - The fields factory type.
 *
 * @see defineModel
 * @see Model
 */
type FactoryReturn<F> = F extends (f: FieldsApi) => infer R ? R : never
type FieldValue<B> = B extends FieldBuilder<infer T>
	? B extends { readonly _optional: true }
		? Exclude<T, undefined> | null
		: T
	: never
type RowShape<R> = {
	[K in keyof R as R[K] extends RelationBuilder ? never : K]: FieldValue<R[K]>
}
type WithImplicitId<Base> = "id" extends keyof Base ? Base : Base & { id: string }
export type InferRow<F> = WithImplicitId<RowShape<FactoryReturn<F>>>

/**
 * A compiled, registered model runtime.
 *
 * Obtained from `defineModel` and registered in the global registry. Exposes
 * the query builder plus the standard row-level CRUD operations. `ir` is
 * resolved lazily (after all models register) so relations can resolve their
 * targets.
 *
 * @typeParam TRow - The inferred row type (from the fields factory).
 *
 * @see defineModel
 * @see QueryBuilder
 * @see InstanceRow
 */
export interface Model<TRow = Row> {
	/** The model's singular camelCase name (also its table name). */
	readonly name: string
	/** The compiled model IR (fields, relations, options). */
	readonly ir: ModelIR
	/** The compiled DSL output (pre-resolution). */
	readonly compiled: CompiledModel
	/** Phantom carrier for the inferred row type. */
	readonly _row?: TRow
	/** Global scopes applied to every query for this model. */
	readonly globalScopes: readonly GlobalScope[]

	/** Start a query builder bound to this model. */
	query(ctx?: QueryContext): QueryBuilder<InstanceRow>
	/** Start a query builder that includes soft-deleted rows. */
	withTrashed(ctx?: QueryContext): QueryBuilder<InstanceRow>
	/** Start a query builder restricted to soft-deleted rows. */
	onlyTrashed(ctx?: QueryContext): QueryBuilder<InstanceRow>
	/** Run a named local scope. */
	scope(name: string, ...args: unknown[]): QueryBuilder<InstanceRow>

	/** Insert a row, applying defaults/timestamps/audit/tenant + hooks. */
	create(data: Row, ctx?: QueryContext): Promise<InstanceRow>
	/** Insert many rows. */
	createMany(rows: Row[], ctx?: QueryContext): Promise<InstanceRow[]>
	/** Find many rows by primary key. */
	findMany(ids: unknown[], ctx?: QueryContext): Promise<InstanceRow[]>
	/** Find a row by primary key. */
	find(id: unknown, ctx?: QueryContext): Promise<InstanceRow | null>
	/** Find a row by primary key, or throw `ModelNotFoundError`. */
	findOrFail(id: unknown, ctx?: QueryContext): Promise<InstanceRow>
	/** Find a row, or return the fallback. */
	findOr<F>(id: unknown, fallback: F | (() => F), ctx?: QueryContext): Promise<InstanceRow | F>
	/** Find a row, or an unsaved detached row. */
	findOrNew(id: unknown, ctx?: QueryContext): Promise<InstanceRow>

	/** First row matching an equality filter. */
	first(where?: Row, ctx?: QueryContext): Promise<InstanceRow | null>
	/** First row, or throw `ModelNotFoundError`. */
	firstOrFail(where?: Row, ctx?: QueryContext): Promise<InstanceRow>
	/** First matching row, or an unsaved row built from the attributes. */
	firstOrNew(attributes: Row, values?: Row, ctx?: QueryContext): Promise<InstanceRow>
	/** First matching row, or create it. */
	firstOrCreate(attributes: Row, values?: Row, ctx?: QueryContext): Promise<InstanceRow>
	/** Create a row, falling back to the first match on a constraint error. */
	createOrFirst(attributes: Row, values?: Row, ctx?: QueryContext): Promise<InstanceRow>
	/** Update the first match, or create it. */
	updateOrCreate(attributes: Row, values: Row, ctx?: QueryContext): Promise<InstanceRow>

	/** Update a row by primary key and re-fetch it. */
	update(id: unknown, data: Row, ctx?: QueryContext): Promise<InstanceRow>
	/** Delete rows by primary key (soft or hard, per model options). */
	delete(id: unknown, ctx?: QueryContext): Promise<void>
	/** Permanently delete rows by primary key. */
	forceDelete(id: unknown, ctx?: QueryContext): Promise<void>
	/** Delete many rows by primary key. Returns the number deleted. */
	destroy(...ids: unknown[]): Promise<number>
	/** Restore a soft-deleted row (clears `deletedAt`). */
	restore(id: unknown, ctx?: QueryContext): Promise<void>
	/** Restore a soft-deleted row, creating it when missing. */
	restoreOrCreate(id: unknown, attributes?: Row, ctx?: QueryContext): Promise<InstanceRow>
	/** Increment a numeric column on a row. */
	increment(id: unknown, field: string, amount?: number, ctx?: QueryContext): Promise<void>
	/** Decrement a numeric column on a row. */
	decrement(id: unknown, field: string, amount?: number, ctx?: QueryContext): Promise<void>
}

const registry = new Map<string, Model>()

/**
 * Every model registered by `defineModel`, in definition order.
 *
 * @returns A read-only view of the global model registry.
 */
export function models(): ReadonlyMap<string, Model> {
	return registry
}

/**
 * Resolve + synchronize tables for every registered model.
 *
 * @param database - The database to sync (defaults to the shared `db`).
 */
export function syncModels(database: KwivaDatabase = defaultDb): void {
	const list = [...registry.values()]
	for (const model of list) void model.ir
	database.sync(list)
}

/**
 * Drop + recreate tables for every registered model (test isolation).
 *
 * Destructive: clears all model data before recreating the schema.
 *
 * @param database - The database to reset (defaults to the shared `db`).
 */
export function resetModels(database: KwivaDatabase = defaultDb): void {
	const list = [...registry.values()]
	for (const model of list) void model.ir
	database.reset(list)
}

function newId(kind: string): string | undefined {
	if (kind === "uuid") return randomUUID()
	if (kind === "ulid") return ulid()
	return undefined
}

/** Collect the hook sources (options.hooks + observers) in firing order. */
function hookSources(options: DefineModelOptions, compiled: CompiledModel): ModelHooks[] {
	const sources: ModelHooks[] = []
	if (options.hooks !== undefined) sources.push(options.hooks)
	for (const observer of options.observers ?? []) sources.push(observer)
	void compiled
	return sources
}

async function fire(sources: ModelHooks[], name: keyof ModelHooks, row: Row, ctx: ModelHookContext): Promise<void> {
	for (const source of sources) {
		const hook = source[name]
		if (hook !== undefined) await hook(row, ctx)
	}
}

interface ModelHookContext {
	session?: unknown
	tx?: unknown
}

/**
 * Define and register a runtime data model.
 *
 * `defineModel` compiles the field DSL + options into a `CompiledModel` (IR),
 * registers the model in the global registry, and returns a `Model` runtime.
 * Row-level CRUD applies model semantics automatically: id generation, field
 * defaults, timestamps, audit columns, tenant scoping, hooks, and observers.
 *
 * @param name - The model's singular camelCase name (used as the table name).
 * @param fields - The fields factory (`(f) => ({ title: f.string() })`).
 * @param options - Model options (timestamps, softDelete, hooks, scopes, …).
 * @returns The registered `Model`, typed with the inferred row type.
 *
 * @see Model
 * @see InferRow
 */
export function defineModel<F extends FieldsFactory>(
	name: string,
	fields: F,
	options: DefineModelOptions = {},
): Model<InferRow<F>> {
	const compiled = compileModel(name, fields, options)
	const globalScopes = options.globalScopes ?? []
	const hooks = hookSources(options, compiled)
	// Expose merged hook sources (options.hooks + observers) to the builder for
	// hook points it owns (onRetrieved / onReplicating).
	;(compiled as unknown as Record<symbol, unknown>)[HOOK_SOURCES] = hooks
	let resolved: ModelIR | undefined

	const model: Model = {
		name,
		compiled,
		globalScopes,
		get ir() {
			if (resolved === undefined) {
				resolved = resolveModelIR(
					compiled,
					registry as unknown as ReadonlyMap<string, { readonly name: string }>,
				)
			}
			return resolved
		},
		query: (ctx = {}) =>
			new QueryBuilder<InstanceRow>(model, registry as unknown as Registry, defaultDb, ctx, false, globalScopes),
		withTrashed: (ctx = {}) =>
			new QueryBuilder<InstanceRow>(model, registry as unknown as Registry, defaultDb, ctx, true, globalScopes),
		onlyTrashed: (ctx = {}) =>
			new QueryBuilder<InstanceRow>(model, registry as unknown as Registry, defaultDb, ctx, true, globalScopes).onlyTrashed(),
		scope: (scopeName, ...args) => model.query().scope(scopeName, ...args),

		async create(data, ctx = {}) {
			const ir = model.ir
			const row: Row = applySetters(compiled, { ...data })
			const hookCtx: ModelHookContext = { session: ctx.session }
			await fire(hooks, "onSaving", row, hookCtx)
			await fire(hooks, "onCreating", row, hookCtx)

			const pk = primaryKeyField(ir)
			if (row[pk.name] === undefined && !pk.autoincrement) {
				row[pk.name] = newId(pk.kind)
			}
			for (const field of ir.fields) {
				if (row[field.name] === undefined && field.hasDefault) row[field.name] = field.default
			}
			if (ir.options.timestamps) {
				const now = new Date()
				if (row.createdAt === undefined) row.createdAt = now
				if (row.updatedAt === undefined) row.updatedAt = now
			}
			if (ir.options.audit) {
				const userId = ctx.session?.userId
				if (row.createdBy === undefined) row.createdBy = userId
				if (row.updatedBy === undefined) row.updatedBy = userId
			}
			if (ir.options.tenantField !== undefined && row[ir.options.tenantField] === undefined && ctx.tenantId !== undefined) {
				row[ir.options.tenantField] = ctx.tenantId
			}

			const kinds = new Map(allColumns(ir).map((field) => [field.name, field.kind]))
			const columns: string[] = []
			const values: SQL[] = []
			for (const [key, value] of Object.entries(row)) {
				if (value === undefined) continue
				const kind = kinds.get(key)
				if (kind === undefined) throw new UnknownFieldError(ir.name, key)
				columns.push(key)
				values.push(sql`${encodeValue(kind, value)}`)
			}
			const insert = sql`insert into ${sql.identifier(ir.name)} (${sql.join(
				columns.map((column) => sql.identifier(column)),
				sql`, `,
			)}) values (${sql.join(values, sql`, `)})`
			defaultDb.runQuery(insert)

			const id = row[pk.name] ?? defaultDb.lastInsertId()
			// Bypass global scopes: the row was just inserted and must be
			// returned even if a global scope would filter it out.
			const created = await model.query(ctx).withoutGlobalScopes().where(pk.name, id).first()
			if (created === null) throw new ModelNotFoundError(name, id)
			await fire(hooks, "onCreated", created, hookCtx)
			await fire(hooks, "onSaved", created, hookCtx)
			return created
		},

		async createMany(rows, ctx = {}) {
			const created: InstanceRow[] = []
			for (const row of rows) created.push(await model.create(row, ctx))
			return created
		},

		async findMany(ids, ctx = {}) {
			const pk = primaryKeyField(model.ir)
			if (ids.length === 0) return []
			return model.query(ctx).whereIn(pk.name, ids).all()
		},

		async find(id, ctx = {}) {
			const pk = primaryKeyField(model.ir)
			return model.query(ctx).where(pk.name, id).first()
		},

		async findOrFail(id, ctx = {}) {
			const row = await model.find(id, ctx)
			if (row === null) throw new ModelNotFoundError(name, id)
			return row
		},

		async findOr<Fn>(id: unknown, fallback: Fn | (() => Fn), ctx: QueryContext = {}) {
			const row = await model.find(id, ctx)
			if (row !== null) return row
			return typeof fallback === "function" ? (fallback as () => Fn)() : fallback
		},

		async findOrNew(id, ctx = {}) {
			const row = await model.find(id, ctx)
			if (row !== null) return row
			const pk = primaryKeyField(model.ir)
			return detached(model, { [pk.name]: id }, ctx)
		},

		async first(where, ctx = {}) {
			const builder = model.query(ctx)
			if (where !== undefined) builder.where(where)
			return builder.first()
		},

		async firstOrFail(where, ctx = {}) {
			const row = await model.first(where, ctx)
			if (row === null) throw new ModelNotFoundError(name, where ?? "first")
			return row
		},

		async firstOrNew(attributes, values = {}, ctx = {}) {
			const existing = await model.first(attributes, ctx)
			if (existing !== null) return existing
			return detached(model, { ...attributes, ...values }, ctx)
		},

		async firstOrCreate(attributes, values = {}, ctx = {}) {
			const existing = await model.first(attributes, ctx)
			if (existing !== null) return existing
			return model.create({ ...attributes, ...values }, ctx)
		},

		async createOrFirst(attributes, values = {}, ctx = {}) {
			try {
				return await model.create({ ...attributes, ...values }, ctx)
			} catch (error) {
				const existing = await model.first(attributes, ctx)
				if (existing !== null) return existing
				throw error
			}
		},

		async updateOrCreate(attributes, values, ctx = {}) {
			const existing = await model.first(attributes, ctx)
			if (existing !== null) {
				const pk = primaryKeyField(model.ir)
				return model.update(existing[pk.name], values, ctx)
			}
			return model.create({ ...attributes, ...values }, ctx)
		},

		async update(id, data, ctx = {}) {
			await model.findOrFail(id, ctx)
			const merged: Row = applySetters(compiled, { ...data })
			const hookCtx: ModelHookContext = { session: ctx.session }
			await fire(hooks, "onSaving", merged, hookCtx)
			await fire(hooks, "onUpdating", merged, hookCtx)
			const updated = await updateModel(
				defaultDb,
				registry as unknown as Registry,
				model.ir,
				id,
				merged,
				ctx,
			)
			await fire(hooks, "onUpdated", updated, hookCtx)
			await fire(hooks, "onSaved", updated, hookCtx)
			return updated as InstanceRow
		},

		async delete(id, ctx = {}) {
			const existing = await model.findOrFail(id, ctx)
			const hookCtx: ModelHookContext = { session: ctx.session }
			await fire(hooks, "onDeleting", existing, hookCtx)
			await deleteModel(defaultDb, model.ir, id, ctx, false, false)
			await fire(hooks, "onDeleted", existing, hookCtx)
		},

		async forceDelete(id, ctx = {}) {
			const existing = await findAny(id, ctx)
			if (existing === null) throw new ModelNotFoundError(name, id)
			const hookCtx: ModelHookContext = { session: ctx.session }
			await fire(hooks, "onForceDeleting", existing, hookCtx)
			await deleteModel(defaultDb, model.ir, id, ctx, true, true)
			await fire(hooks, "onDeleted", existing, hookCtx)
		},

		async destroy(...ids) {
			let count = 0
			for (const id of ids) {
				await model.delete(id)
				count += 1
			}
			return count
		},

		async restore(id, ctx = {}) {
			const hookCtx: ModelHookContext = { session: ctx.session }
			const existing = await findAny(id, ctx)
			if (existing !== null) await fire(hooks, "onRestoring", existing, hookCtx)
			await restoreModel(defaultDb, model.ir, id, ctx)
			const restored = await findAny(id, ctx)
			if (restored === null) throw new ModelNotFoundError(name, id)
			if (existing !== null) await fire(hooks, "onRestored", restored, hookCtx)
		},

		async restoreOrCreate(id, attributes = {}, ctx = {}) {
			const trashed = await findAny(id, ctx)
			if (trashed !== null) {
				if (trashed.deletedAt !== null && trashed.deletedAt !== undefined) await model.restore(id, ctx)
				const restored = await findAny(id, ctx)
				if (restored === null) throw new ModelNotFoundError(name, id)
				return restored
			}
			return model.create({ ...attributes, [primaryKeyField(model.ir).name]: id }, ctx)
		},

		async increment(id, field, amount = 1, ctx = {}) {
			const pk = primaryKeyField(model.ir)
			await model.findOrFail(id, ctx)
			model.query(ctx).where(pk.name, id).increment(field, amount)
		},

		async decrement(id, field, amount = 1, ctx = {}) {
			const pk = primaryKeyField(model.ir)
			await model.findOrFail(id, ctx)
			model.query(ctx).where(pk.name, id).decrement(field, amount)
		},
	}

	/** Look a row up regardless of soft-delete / global-scope filtering. */
	async function findAny(id: unknown, ctx: QueryContext): Promise<InstanceRow | null> {
		const pk = primaryKeyField(model.ir)
		return model.withTrashed(ctx).withoutGlobalScopes().where(pk.name, id).first()
	}

	registry.set(name, model)
	return model as Model<InferRow<F>>
}

/** Apply accessor setters to an inbound data map. */
function applySetters(compiled: CompiledModel, data: Row): Row {
	if (compiled.attributes === undefined) return data
	for (const [key, attribute] of Object.entries(compiled.attributes)) {
		if (attribute.set !== undefined && key in data) attribute.set(data[key], data)
	}
	return data
}

/** Build a detached (unsaved) row carrying `save`/`fill` helpers. */
function detached(model: Model, data: Row, ctx: QueryContext): InstanceRow {
	const row: Row = { ...data }
	const save = async (): Promise<InstanceRow> => model.create(row, ctx)
	const fill = (next: Row): InstanceRow => {
		Object.assign(row, next)
		return row as InstanceRow
	}
	Object.defineProperty(row, "save", { value: save, enumerable: false, configurable: true })
	Object.defineProperty(row, "fill", { value: fill, enumerable: false, configurable: true })
	return row as InstanceRow
}
