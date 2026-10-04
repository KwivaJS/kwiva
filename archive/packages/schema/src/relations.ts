// Relation declarators for the field DSL. See docs/framework/foundation/03.
//
// Relations capture a *lazy* reference (`() => User`) so model files can
// reference each other without import cycles. The thunk is only invoked at
// model-scan time by the IR resolution pass (ir.ts), never at definition time.

/** Anything that can be a relation target: a model object carrying its name. */
export interface ModelLike {
	readonly name: string
}

/** A lazy reference to another model — deliberately never `Model` directly. */
export type ModelRef = () => ModelLike

/**
 * The cardinality of a model-to-model relationship.
 *
 * - `"belongsTo"` — this model holds the foreign key (e.g. `Post.authorId → User`)
 * - `"hasMany"` — the related model holds the foreign key (e.g. `User → Post[]`)
 * - `"hasOne"` — like `hasMany` but returns a single record (e.g. `User → Profile`)
 * - `"belongsToMany"` — many-to-many via a join model
 *
 * @see RelationDescriptor
 * @see RelationIR
 */
export type RelationKind = "belongsTo" | "hasMany" | "hasOne" | "belongsToMany"

/**
 * Plain relation descriptor (no methods — ADR-0018).
 *
 * Captures the relationship metadata that the IR compiler reads. App code
 * works with `RelationBuilder` instead.
 *
 * @see RelationBuilder
 * @see RelationIR
 */
export interface RelationDescriptor {
	/** The cardinality of the relationship. */
	readonly kind: RelationKind
	/** Lazy reference to the target model (avoids circular imports). */
	readonly target: ModelRef
	/** Join model for `belongsToMany` (lazy ref). */
	readonly through?: ModelRef
	/** Whether the relation is optional (nullable FK). */
	readonly optional: boolean
}

/**
 * A relation descriptor plus its chainable modifiers.
 *
 * Currently the only modifier is `.optional()`. All modifier methods return
 * a new `RelationBuilder` — the original is never mutated.
 *
 * @see RelationDescriptor
 * @see RelationApi
 */
export interface RelationBuilder {
	readonly desc: RelationDescriptor
	/** Mark the relation as optional (nullable foreign key). */
	optional(): RelationBuilder
}

function makeRelationBuilder(desc: RelationDescriptor): RelationBuilder {
	return {
		desc,
		optional: () => makeRelationBuilder({ ...desc, optional: true }),
	}
}

/**
 * The relation half of the `f` object handed to `defineModel`.
 *
 * Each method takes a *lazy* `ModelRef` thunk (`() => User`) rather than a
 * model value so that model files can reference each other without import
 * cycles. The thunk is only invoked at model-scan time.
 *
 * @example
 * ```ts
 * defineModel('posts', (f) => ({
 *   author: f.belongsTo(() => User),
 *   comments: f.hasMany(() => Comment),
 *   profile: f.hasOne(() => Profile).optional(),
 *   roles: f.belongsToMany(() => Role, () => UserRole),
 * }))
 * ```
 *
 * @see RelationBuilder
 * @see FieldApi
 * @see FieldsApi
 */
export interface RelationApi {
	/** Create a many-to-one relation (this model holds the foreign key). */
	belongsTo(target: ModelRef): RelationBuilder
	/** Create a one-to-many relation (target model holds the foreign key). */
	hasMany(target: ModelRef): RelationBuilder
	/** Create a one-to-one relation (target model holds the foreign key). */
	hasOne(target: ModelRef): RelationBuilder
	/** Create a many-to-many relation through the given join model. */
	belongsToMany(target: ModelRef, through: ModelRef): RelationBuilder
}

/**
 * Construct a fresh relation API. Each `defineModel` call gets its own.
 *
 * @returns A relation API with all four declarators.
 */
export function makeRelationApi(): RelationApi {
	return {
		belongsTo: (target) => makeRelationBuilder({ kind: "belongsTo", target, optional: false }),
		hasMany: (target) => makeRelationBuilder({ kind: "hasMany", target, optional: false }),
		hasOne: (target) => makeRelationBuilder({ kind: "hasOne", target, optional: false }),
		belongsToMany: (target, through) =>
			makeRelationBuilder({ kind: "belongsToMany", target, through, optional: false }),
	}
}

/**
 * Narrow `value` to a `RelationBuilder` when it structurally matches one.
 *
 * Used by the IR compiler to distinguish relation entries from field entries
 * in a `defineModel` return object.
 *
 * @param value - The candidate value from a fields factory return object.
 * @returns `true` when `value` is a `RelationBuilder`.
 */
export function isRelationBuilder(value: unknown): value is RelationBuilder {
	if (typeof value !== "object" || value === null || !("desc" in value)) return false
	const desc = (value as { desc: unknown }).desc
	return (
		typeof desc === "object" &&
		desc !== null &&
		"target" in desc &&
		typeof (desc as { target: unknown }).target === "function"
	)
}
