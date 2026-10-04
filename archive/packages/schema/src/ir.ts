// The model intermediate representation (IR) — the frozen contract every
// downstream consumer reads (DB/migrations, REST routes, RPC client, Studio,
// OpenAPI, MCP). See docs/framework/foundation/03-data-layer-models.md.
//
// ⚠️ IR FREEZE (B008): the core shape below is frozen as v1 and additive-only
// from Batch B008 onward. Consumers build against the exported `ModelIR` type;
// changing this shape requires an ADR amendment (AGENTS.md, ADR-0004/0018).
// New field kinds/options may be *added*; existing keys must not be renamed or
// removed without an amendment.

import type { FieldBuilder, FieldDescriptor, FieldKind } from "./fields.js"
import { makeFieldApi } from "./fields.js"
import type { FieldApi } from "./fields.js"
import type { ModelRef, RelationApi, RelationBuilder, RelationKind } from "./relations.js"
import { isRelationBuilder, makeRelationApi } from "./relations.js"
import type { FieldConstraints, StandardSchema } from "./validation.js"

/** Current IR version. Additive changes keep this value. */
export const IR_VERSION = 1

/** Injected timestamp field names (options.timestamps === true). */
export const TIMESTAMP_FIELDS = { createdAt: "createdAt", updatedAt: "updatedAt" } as const
/** Injected soft-delete field name (options.softDelete === true). */
export const SOFT_DELETE_FIELD = "deletedAt" as const
/** Injected audit field names (options.audit === true). */
export const AUDIT_FIELDS = { createdBy: "createdBy", updatedBy: "updatedBy" } as const

// ---------------------------------------------------------------------------
// Serializable IR (the frozen contract)
// ---------------------------------------------------------------------------

/**
 * Serializable representation of a single field within a model.
 *
 * This is part of the frozen IR contract (B008). Consumers build against this
 * type; changing its shape requires an ADR amendment.
 *
 * @see ModelIR
 * @see FieldDescriptor
 */
export interface FieldIR {
	/** Canonical field name (the key in `defineModel`'s return object). */
	name: string
	/** Storage-level type category. */
	kind: FieldKind
	/** Whether the field is nullable in the database. */
	optional: boolean
	/** Whether the field has a static default value. */
	hasDefault: boolean
	/** The static default value (only meaningful when `hasDefault` is true). */
	default?: unknown
	/** Enforce a UNIQUE constraint on this column. */
	unique: boolean
	/** Create a non-unique index on this column. */
	indexed: boolean
	/** Whether this field is the model's primary key. */
	primaryKey: boolean
	/** Whether the field uses SQLite `AUTOINCREMENT`. */
	autoincrement: boolean
	/** Human-readable description (e.g. for OpenAPI/Studio). */
	description?: string
	/** Allowed values when `kind` is `"enum"`. */
	enumValues?: string[]
	/** Serializable constraint metadata from `.validation()`. */
	constraints?: FieldConstraints
	/** Whether a Standard Schema validator was attached via `.validation()`. */
	hasValidation: boolean
}

/**
 * Serializable representation of a model-to-model relationship.
 *
 * The `target` string holds the referenced model's name; lazy `ModelRef`
 * thunks are resolved at scan time by `resolveModelIR`.
 *
 * @see ModelIR
 * @see RelationKind
 */
export interface RelationIR {
	/** The relation field name (e.g. `"author"` for `f.belongsTo(() => User)`). */
	name: string
	/** The cardinality of the relationship. */
	kind: RelationKind
	/** Name of the target model (resolved from the lazy ref). */
	target: string
	/** Name of the join model (only set for `belongsToMany`). */
	through?: string
}

/**
 * A database-level index definition.
 *
 * @see ModelOptionsIR
 * @see ModelIndex
 */
export interface IndexIR {
	/** Column names that compose the index. */
	columns: string[]
	/** When `true`, the index enforces a UNIQUE constraint. */
	unique?: boolean
}

/**
 * Serialized model-level options (the `options` key in `ModelIR`).
 *
 * This is the frozen, fully-normalized representation. Author-facing
 * `ModelOptions` uses optional booleans; this IR uses explicit `false`
 * defaults so every consumer sees a complete shape.
 *
 * @see ModelIR
 * @see ModelOptions
 */
export interface ModelOptionsIR {
	/** Whether `createdAt`/`updatedAt` columns are injected. */
	timestamps: boolean
	/** Whether a `deletedAt` soft-delete column is injected. */
	softDelete: boolean
	/** Whether `createdBy`/`updatedBy` audit columns are injected. */
	audit: boolean
	/** Column name used for tenancy scoping (injected by B019). */
	tenantField?: string
	/** Permission namespace for generated routes and Studio. `false` disables gating. */
	permission?: string | false
	/** Whether the model generates REST routes. */
	routes: boolean
	/**
	 * ADDITIVE (post-B008): inline query-cache rule for this model.
	 *
	 * @see ModelOptions.cache
	 */
	cache?: ModelCacheRule
	/**
	 * ADDITIVE (post-B008): inline rate-limit rule for generated routes.
	 *
	 * @see ModelOptions.rateLimit
	 */
	rateLimit?: ModelRateLimitRule
	/** Composite UNIQUE constraints (each inner array is a set of column names). */
	uniques: string[][]
	/** Explicit index definitions. */
	indexes: IndexIR[]
	/** `true` when the author supplied at least one lifecycle hook. */
	hasHooks: boolean
	/** Names of computed/derived fields (key names in `ModelOptions.computed`). */
	computed: string[]
	/**
	 * ADDITIVE (post-B008): fields removed from serialized output.
	 *
	 * @see ModelOptions.hidden
	 */
	hidden: string[]
	/**
	 * ADDITIVE (post-B008): when non-empty, only these fields are serialized.
	 *
	 * @see ModelOptions.visible
	 */
	visible: string[]
	/**
	 * ADDITIVE (post-B008): computed fields always included in serialization.
	 *
	 * @see ModelOptions.appends
	 */
	appends: string[]
}

/**
 * The top-level model intermediate representation — the frozen contract that
 * every downstream consumer reads (DB/migrations, REST routes, RPC client,
 * Studio, OpenAPI, MCP).
 *
 * @remarks
 * **IR Freeze (B008):** The shape is additive-only from B008 onward. New field
 * kinds or options may be *added*; existing keys must not be renamed or
 * removed without an ADR amendment (ADR-0004/0018).
 *
 * @example
 * ```ts
 * // A typical ModelIR after compiling a defineModel call:
 * const ir: ModelIR = {
 *   irVersion: 1,
 *   name: 'posts',
 *   fields: [
 *     { name: 'id', kind: 'uuid', optional: false, ... },
 *     { name: 'title', kind: 'string', optional: false, ... },
 *   ],
 *   relations: [{ name: 'author', kind: 'belongsTo', target: 'users' }],
 *   options: { timestamps: true, softDelete: false, ... },
 * }
 * ```
 *
 * @see compileModel
 * @see resolveModelIR
 * @see FieldIR
 * @see RelationIR
 * @see ModelOptionsIR
 */
export interface ModelIR {
	/** IR version marker (currently `1`). */
	irVersion: typeof IR_VERSION
	/** The model's name as passed to `defineModel`. */
	name: string
	/** All declared and injected fields (including timestamps, soft-delete, audit). */
	fields: FieldIR[]
	/** All declared relationships. */
	relations: RelationIR[]
	/** Normalized model-level options. */
	options: ModelOptionsIR
}

/**
 * An index definition as supplied by the author in `ModelOptions.indexes`.
 *
 * This is the author-facing form; the serialized IR uses `IndexIR` instead.
 *
 * @see ModelOptions
 * @see IndexIR
 */
export interface ModelIndex {
	/** Column names that compose the index. */
	columns: string[]
	/** When `true`, the index enforces a UNIQUE constraint. */
	unique?: boolean
}

/**
 * Inline query-cache rule accepted by `ModelOptions.cache`.
 *
 * This caches query results per model (keyed by query signature + tenant), not
 * whole responses — response/route caching is declared in
 * `kwiva.config.ts > routes` or inline on `defineController`.
 *
 * @see ModelOptions.cache
 */
export interface ModelCacheRule {
	/** Time-to-live in seconds for cached query results. */
	ttl?: number
	/** Cache tags for targeted invalidation. */
	tags?: string[]
	/** Serve stale while revalidating in the background. */
	swr?: boolean
}

/**
 * Inline rate-limit rule accepted by `ModelOptions.rateLimit`.
 *
 * @see ModelOptions.rateLimit
 */
export interface ModelRateLimitRule {
	/** Maximum requests per window. */
	max: number
	/** Window length in seconds. */
	per: number
}

/**
 * Context available to model lifecycle hooks.
 *
 * @see ModelHooks
 */
export interface ModelHookContext {
	/** The current session (contains `userId` when auth is wired). */
	session?: unknown
	/** The active database transaction (when inside `db.transaction`). */
	tx?: unknown
}

/**
 * Lifecycle hooks that fire during model CRUD operations.
 *
 * Hooks receive the row being operated on and a context carrying the session
 * and transaction. Any hook may be synchronous or return a `Promise`.
 *
 * @example
 * ```ts
 * defineModel('users', (f) => ({ name: f.string() }), {
 *   hooks: {
 *     onCreating(row, { session }) {
 *       row.createdBy = session?.userId
 *     },
 *   },
 * })
 * ```
 *
 * @see ModelHookContext
 * @see ModelOptions
 */
export interface ModelHooks {
	// --- baseline (B005) -----------------------------------------------------
	/** Fires before the row is inserted. Mutate `row` in-place to set defaults. */
	onCreating?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>
	/** Fires after the row has been inserted and re-fetched. */
	onCreated?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>
	/** Fires before the row is updated. Mutate `row` in-place. */
	onUpdating?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>
	/** Fires after the row has been updated and re-fetched. */
	onUpdated?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>
	/** Fires before the row is deleted (hard or soft). */
	onDeleting?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>
	/** Fires after the row has been deleted. */
	onDeleted?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>

	// --- additive (Eloquent-parity) ------------------------------------------
	/** Fires after a row is retrieved from the database (hydration). */
	onRetrieved?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>
	/** Fires before any create-or-update save. Mutate `row` in-place. */
	onSaving?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>
	/** Fires after any create-or-update save. */
	onSaved?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>
	/** Fires before a soft-deleted row is restored. */
	onRestoring?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>
	/** Fires after a soft-deleted row is restored. */
	onRestored?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>
	/** Fires before a soft-deleted row is permanently removed. */
	onForceDeleting?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>
	/** Fires after a row has been replicated (`replicate`). */
	onReplicating?(row: Record<string, unknown>, ctx: ModelHookContext): void | Promise<void>
}

/**
 * A computed accessor/mutator pair (Eloquent `Attribute`-style).
 *
 * `get` derives a value from a hydrated row; `set` mutates the inbound data
 * map before it is persisted. Either side is optional.
 *
 * @see ModelOptions.attributes
 */
export interface ModelAttribute {
	/** Derive the field's value from a row (read path). */
	get?(row: Record<string, unknown>): unknown
	/** Fold an incoming value into the row's data map (write path). */
	set?(value: unknown, data: Record<string, unknown>): void
}

/**
 * A named local scope: a function that receives the query builder plus any
 * call arguments and constrains the query (Eloquent `scopeFoo`).
 *
 * Runtime-only — never serialized into the model IR.
 *
 * @see ModelOptions.scopes
 */
export type ModelScope = (query: never, ...args: never[]) => void

/**
 * Author-facing model options supplied as the third argument to `defineModel`.
 *
 * All fields are optional; defaults are applied by the compiler via
 * `normalizeOptions` into a complete `ModelOptionsIR`.
 *
 * @example
 * ```ts
 * defineModel('posts', (f) => ({ title: f.string() }), {
 *   timestamps: true,
 *   softDelete: true,
 *   permission: 'posts',
 *   indexes: [{ columns: ['title'] }],
 * })
 * ```
 *
 * @see ModelOptionsIR
 * @see ModelHooks
 */
export interface ModelOptions {
	/** Inject `createdAt`/`updatedAt` columns. */
	timestamps?: boolean
	/** Inject a `deletedAt` column for soft-delete support. */
	softDelete?: boolean
	/** Inject `createdBy`/`updatedBy` audit columns. */
	audit?: boolean
	/** Column name used for tenancy scoping. */
	tenantField?: string
	/** Permission namespace for generated routes. `false` disables gating. */
	permission?: string | false
	/** When `false`, no REST routes are generated for this model. */
	routes?: boolean
	/**
	 * Inline query-cache rule for this model (ADR-0020). Overrides
	 * `src/config/cache.ts` defaults for this model's query results.
	 */
	cache?: ModelCacheRule
	/** Inline rate-limit rule applied to this model's generated routes (ADR-0020). */
	rateLimit?: ModelRateLimitRule
	/** Composite UNIQUE constraints. */
	uniques?: string[][]
	/** Explicit index definitions. */
	indexes?: ModelIndex[]
	/** Lifecycle hooks. */
	hooks?: ModelHooks
	/** Computed/derived fields (key → row → value). */
	computed?: Record<string, (row: Record<string, unknown>) => unknown>
	/**
	 * Computed accessors/mutators with an optional write path.
	 *
	 * @see ModelAttribute
	 */
	attributes?: Record<string, ModelAttribute>
	/** Fields stripped from serialized output. */
	hidden?: string[]
	/** When non-empty, only these fields are serialized. */
	visible?: string[]
	/** Computed fields always included in serialized output. */
	appends?: string[]
	/** Named local query scopes (`Model.query().scope("published")`). */
	scopes?: Record<string, ModelScope>
}

/**
 * A relation that still holds its lazy thunk (resolved at scan time).
 *
 * The `target` and `through` fields are `ModelRef` thunks — functions that
 * return a `ModelLike` when invoked. This indirection is what makes circular
 * model references safe: the thunks are only called during `resolveModelIR`
 * after every model module has been evaluated.
 *
 * @see ModelIR
 * @see resolveModelIR
 * @see RelationIR
 */
export interface PendingRelation {
	/** The relation field name. */
	name: string
	/** The cardinality of the relationship. */
	kind: RelationKind
	/** Lazy reference to the target model. */
	target: ModelRef
	/** Lazy reference to the join model (only for `belongsToMany`). */
	through?: ModelRef
	/** Whether the relation is optional (nullable FK). */
	optional: boolean
}

/**
 * The runtime artifact produced by `compileModel`, before relation resolution.
 *
 * Contains the compiled fields, pending (unresolved) relations, and
 * runtime-only artifacts like validators and field metadata that are never
 * serialized into the frozen `ModelIR`.
 *
 * @see compileModel
 * @see resolveModelIR
 * @see ModelIR
 */
export interface CompiledModel {
	/** The model's name. */
	name: string
	/** All declared fields in IR form. */
	fields: FieldIR[]
	/** Relations whose lazy thunks have not yet been resolved. */
	pendingRelations: PendingRelation[]
	/** Normalized model-level options. */
	options: ModelOptionsIR
	/** Runtime-only Standard Schema validators keyed by field name. Never serialized. */
	validators: Record<string, StandardSchema<unknown>>
	/** Runtime-only field metadata keyed by name (for query building and hydration). */
	fieldMeta: Record<string, { kind: FieldKind; optional: boolean; enumValues?: readonly string[] }>
	/** Lifecycle hooks, if any. */
	hooks?: ModelHooks
	/** Computed/derived fields, if any. */
	computed?: Record<string, (row: Record<string, unknown>) => unknown>
	/** Accessor/mutator pairs, if any. Runtime-only. */
	attributes?: Record<string, ModelAttribute>
	/** Named local query scopes, if any. Runtime-only. */
	scopes?: Record<string, ModelScope>
}

/**
 * The `f` object handed to a `defineModel` fields factory.
 *
 * Combines both the field DSL (`FieldApi`) and the relation DSL
 * (`RelationApi`) so authors can declare fields and relations in a single
 * callback.
 *
 * @see FieldApi
 * @see RelationApi
 * @see FieldsFactory
 */
export type FieldsApi = FieldApi & RelationApi

/**
 * The callback signature for `defineModel`'s second argument.
 *
 * Receives the combined field + relation API and must return an object whose
 * values are either `FieldBuilder` or `RelationBuilder` instances.
 *
 * @see FieldsApi
 * @see defineModel
 */
export type FieldsFactory = (f: FieldsApi) => Record<string, FieldBuilder<unknown> | RelationBuilder>

// ---------------------------------------------------------------------------
// Compiler
// ---------------------------------------------------------------------------

/** Compile a `defineModel`-shaped call into a runtime `CompiledModel`.
 * Relations keep their thunks; call `resolveModelIR` at scan time. */
export function compileModel(
	name: string,
	fieldsFactory: FieldsFactory,
	options: ModelOptions = {},
): CompiledModel {
	const f: FieldsApi = { ...makeFieldApi(), ...makeRelationApi() }
	const raw = fieldsFactory(f)

	const fields: FieldIR[] = []
	const pendingRelations: PendingRelation[] = []
	const validators: Record<string, StandardSchema<unknown>> = {}
	const fieldMeta: CompiledModel["fieldMeta"] = {}

	for (const [key, value] of Object.entries(raw)) {
		if (isRelationBuilder(value)) {
			const rel = value.desc
			const relation: PendingRelation = {
				name: key,
				kind: rel.kind,
				target: rel.target,
				optional: rel.optional,
			}
			if (rel.through !== undefined) relation.through = rel.through
			pendingRelations.push(relation)
			continue
		}
		const descriptor = (value as FieldBuilder<unknown>).desc
		fields.push(fieldToIR(key, descriptor))
		fieldMeta[key] = {
			kind: descriptor.kind,
			optional: descriptor.optional,
			enumValues: descriptor.enumValues,
		}
		if (descriptor.schema !== undefined) validators[key] = descriptor.schema
	}

	// Inject an implicit uuid primary key when the model declares none, so
	// `defineModel('todos', (f) => ({ title: f.string() }))` is valid (UC-2).
	if (!fields.some((field) => field.primaryKey)) {
		fields.unshift({
			name: "id",
			kind: "uuid",
			optional: false,
			hasDefault: false,
			unique: false,
			indexed: false,
			primaryKey: true,
			autoincrement: false,
			hasValidation: false,
		})
		fieldMeta["id"] = { kind: "uuid", optional: false }
	}

	const compiled: CompiledModel = {
		name,
		fields,
		pendingRelations,
		options: normalizeOptions(options),
		validators,
		fieldMeta,
	}
	if (options.hooks !== undefined) compiled.hooks = options.hooks
	if (options.computed !== undefined) compiled.computed = options.computed
	if (options.attributes !== undefined) compiled.attributes = options.attributes
	if (options.scopes !== undefined) compiled.scopes = options.scopes
	return compiled
}

function fieldToIR(name: string, descriptor: FieldDescriptor<unknown>): FieldIR {
	const field: FieldIR = {
		name,
		kind: descriptor.kind,
		optional: descriptor.optional,
		hasDefault: descriptor.hasDefault,
		unique: descriptor.unique,
		indexed: descriptor.indexed,
		primaryKey: descriptor.primaryKey,
		autoincrement: descriptor.autoincrement,
		hasValidation: descriptor.schema !== undefined,
	}
	if (descriptor.hasDefault) field.default = descriptor.defaultValue
	if (descriptor.description !== undefined) field.description = descriptor.description
	if (descriptor.enumValues !== undefined) field.enumValues = [...descriptor.enumValues]
	if (descriptor.constraints !== undefined) field.constraints = { ...descriptor.constraints }
	return field
}

function normalizeOptions(options: ModelOptions): ModelOptionsIR {
	const normalized: ModelOptionsIR = {
		timestamps: options.timestamps ?? false,
		softDelete: options.softDelete ?? false,
		audit: options.audit ?? false,
		routes: options.routes ?? true,
		uniques: options.uniques ?? [],
		indexes: options.indexes ?? [],
		hasHooks: options.hooks !== undefined && Object.keys(options.hooks).length > 0,
		computed: options.computed !== undefined ? Object.keys(options.computed) : [],
		hidden: options.hidden ?? [],
		visible: options.visible ?? [],
		appends: options.appends ?? [],
	}
	if (options.tenantField !== undefined) normalized.tenantField = options.tenantField
	if (options.permission !== undefined) normalized.permission = options.permission
	if (options.cache !== undefined) normalized.cache = options.cache
	if (options.rateLimit !== undefined) normalized.rateLimit = options.rateLimit
	return normalized
}

/**
 * Resolve a `CompiledModel`'s lazy relation thunks into concrete `RelationIR`
 * entries. Invoked at model-scan time (B006), once every model module has been
 * evaluated — this is what makes circular model references safe.
 */
export function resolveModelIR(
	compiled: CompiledModel,
	registry: ReadonlyMap<string, { readonly name: string }>,
): ModelIR {
	const relations: RelationIR[] = []
	for (const pending of compiled.pendingRelations) {
		const target = pending.target()
		if (target === undefined || target === null || typeof target.name !== "string") {
			throw new Error(`model "${compiled.name}": relation "${pending.name}" target is not a model`)
		}
		if (!registry.has(target.name)) {
			throw new Error(
				`model "${compiled.name}": relation "${pending.name}" references unknown model "${target.name}"`,
			)
		}
		const relation: RelationIR = { name: pending.name, kind: pending.kind, target: target.name }
		if (pending.through !== undefined) {
			const through = pending.through()
			if (through === undefined || through === null || typeof through.name !== "string") {
				throw new Error(`model "${compiled.name}": relation "${pending.name}" has an invalid join model`)
			}
			relation.through = through.name
		}
		relations.push(relation)
	}
	return {
		irVersion: IR_VERSION,
		name: compiled.name,
		fields: compiled.fields,
		relations,
		options: compiled.options,
	}
}
