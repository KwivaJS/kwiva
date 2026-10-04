// The field DSL: `(f) => ({ ... })` field factories and their modifier chain.
// See docs/framework/foundation/03-data-layer-models.md and ADR-0018.
//
// A field *descriptor* is a plain, inspectable object (no classes). A field
// *builder* wraps a descriptor and exposes the chainable modifiers, so the
// modifier method names never collide with descriptor keys. The IR compiler
// (ir.ts) reads `builder.desc`.

import type { FieldConstraints, StandardSchema, ValidationChain } from "./validation.js"
import { baseSchemaForKind, isStandardSchema, makeValidationChain } from "./validation.js"

/**
 * Storage-level field kinds supported by the model DSL.
 *
 * Each kind maps to a specific SQLite column type (via `sqlTypeFor`) and
 * determines how values are encoded/decoded. The `"id"` kind is not a
 * storage kind — identity is expressed via the `primaryKey` flag on any kind.
 *
 * @see FieldDescriptor
 * @see FieldApi
 */
export type FieldKind =
	| "string"
	| "text"
	| "integer"
	| "float"
	| "boolean"
	| "timestamp"
	| "date"
	| "json"
	| "enum"
	| "uuid"
	| "ulid"
	| "bytes"

/**
 * Strategy for `f.id()`. Determines the primary key column type.
 *
 * - `"uuid"` — random UUID v4 (default)
 * - `"ulid"` — ULID (lexicographically sortable)
 * - `"autoincrement"` — SQLite `INTEGER PRIMARY KEY AUTOINCREMENT`
 *
 * @see FieldApi
 */
export type IdStrategy = "uuid" | "ulid" | "autoincrement"

/**
 * Plain, inspectable field descriptor (no methods).
 *
 * Descriptors are the immutable data that `compileModel` reads to produce
 * `FieldIR`. They are never exposed to app code directly — app code works
 * with `FieldBuilder` instead.
 *
 * @see FieldBuilder
 * @see FieldIR
 */
export interface FieldDescriptor<T = unknown> {
	/** The storage-level type category. */
	readonly kind: FieldKind
	/** Whether the field is nullable. */
	readonly optional: boolean
	/** Whether the field has a static default value. */
	readonly hasDefault: boolean
	/** The static default value (only meaningful when `hasDefault` is true). */
	readonly defaultValue?: unknown
	/** Enforce a UNIQUE constraint. */
	readonly unique: boolean
	/** Create a non-unique index. */
	readonly indexed: boolean
	/** Whether this field is the model's primary key. */
	readonly primaryKey: boolean
	/** Whether the field uses SQLite `AUTOINCREMENT`. */
	readonly autoincrement: boolean
	/** Human-readable description (e.g. for OpenAPI/Studio). */
	readonly description?: string
	/** Allowed values when `kind` is `"enum"`. */
	readonly enumValues?: readonly string[]
	/** Serializable constraint metadata from `.validation()`. */
	readonly constraints?: FieldConstraints
	/**
	 * Runtime-only Standard Schema validator. Never serialized into the model
	 * IR — this stays in the `CompiledModel.validators` map.
	 */
	readonly schema?: StandardSchema<unknown>
	/** Phantom type marker — carries the inferred field type. */
	readonly _type?: T
}

/**
 * A field descriptor plus its chainable modifiers.
 *
 * Every `f.string()`, `f.integer()`, etc. returns a `FieldBuilder`. Call
 * modifiers like `.optional()`, `.unique()`, `.validation()` to configure
 * the field. The final builder's `desc` is read by the IR compiler.
 *
 * All modifier methods return a *new* `FieldBuilder` — the original is
 * never mutated.
 *
 * @see FieldDescriptor
 * @see FieldApi
 * @see OptionalFieldBuilder
 */
export interface FieldBuilder<T = unknown> {
	readonly desc: FieldDescriptor<T>

	/** Mark the field as nullable. */
	optional(): OptionalFieldBuilder<T>
	/** Set a static default value. */
	default(value: T): FieldBuilder<T>
	/** Enforce a UNIQUE constraint on this column. */
	unique(): FieldBuilder<T>
	/** Create a non-unique index on this column. */
	indexed(): FieldBuilder<T>
	/** Mark this field as the model's primary key. */
	primaryKey(): FieldBuilder<T>
	/** Use SQLite `AUTOINCREMENT` (only meaningful for integer primary keys). */
	autoincrement(): FieldBuilder<T>
	/** Attach a human-readable description. */
	description(text: string): FieldBuilder<T>

	/**
	 * Attach a Standard Schema validator to this field.
	 *
	 * Accepts either a Standard Schema directly (valibot, zod, arktype, etc.)
	 * or a callback that receives a Kwiva `ValidationChain` and returns a
	 * schema. The callback form lets you use `.min()`, `.max()`, `.email()`,
	 * etc. without importing a specific validation library.
	 *
	 * @param schema - A Standard Schema, or a callback annotating the chain.
	 */
	validation(schema: StandardSchema<unknown>): FieldBuilder<T>
	validation<TOut>(fn: (s: ValidationChain<T>) => StandardSchema<TOut>): FieldBuilder<TOut>
}

/**
 * A field made optional via `.optional()`.
 *
 * Carries a literal `_optional` marker so model row types can distinguish
 * optional fields from required ones when inferring the TypeScript type.
 *
 * @see FieldBuilder
 * @see InferRow
 */
export interface OptionalFieldBuilder<T> extends FieldBuilder<T | undefined> {
	readonly _optional: true
}

function isNumericKind(kind: FieldKind): boolean {
	return kind === "integer" || kind === "float"
}

function makeBuilder<T>(desc: FieldDescriptor<T>): FieldBuilder<T> {
	const builder: FieldBuilder<T> = {
		desc,
		optional: () => makeBuilder<T | undefined>({ ...desc, optional: true }) as OptionalFieldBuilder<T>,
		default: (value: T) => makeBuilder<T>({ ...desc, hasDefault: true, defaultValue: value }),
		unique: () => makeBuilder<T>({ ...desc, unique: true }),
		indexed: () => makeBuilder<T>({ ...desc, indexed: true }),
		primaryKey: () => makeBuilder<T>({ ...desc, primaryKey: true }),
		autoincrement: () => makeBuilder<T>({ ...desc, autoincrement: true }),
		description: (text: string) => makeBuilder<T>({ ...desc, description: text }),
		validation: ((
			arg: StandardSchema<unknown> | ((s: ValidationChain<T>) => StandardSchema<unknown>),
		) => {
			if (typeof arg === "function") {
				const chain = makeValidationChain<T>(
					baseSchemaForKind(desc.kind, desc.enumValues),
					{ numeric: isNumericKind(desc.kind) },
				)
				const result = arg(chain) as StandardSchema<unknown> & { constraints?: FieldConstraints }
				return makeBuilder<unknown>({
					...desc,
					schema: result,
					constraints: result.constraints ?? chain.constraints,
				})
			}
			if (!isStandardSchema(arg)) {
				throw new TypeError(".validation() expects a Standard Schema or a callback returning one")
			}
			return makeBuilder<unknown>({ ...desc, schema: arg })
		}) as FieldBuilder<T>["validation"],
	}
	return builder
}

/**
 * The field half of the `f` object handed to `defineModel`'s fields factory.
 *
 * Each method returns a `FieldBuilder` for the corresponding storage kind.
 * Chain modifiers on the returned builder to configure defaults, constraints,
 * validation, etc.
 *
 * @example
 * ```ts
 * defineModel('posts', (f) => ({
 *   id: f.id(),
 *   title: f.string().validation((s) => s.min(1).max(200)),
 *   body: f.text().optional(),
 *   status: f.enum('draft', 'published').default('draft').indexed(),
 * }))
 * ```
 *
 * @see FieldBuilder
 * @see RelationApi
 * @see FieldsApi
 */
export interface FieldApi {
	/** Create an auto-generated primary key field. */
	id(strategy?: IdStrategy): FieldBuilder<string>
	/** Create a short string field (VARCHAR). */
	string(): FieldBuilder<string>
	/** Create a long text field (TEXT). */
	text(): FieldBuilder<string>
	/** Create an integer field. */
	integer(): FieldBuilder<number>
	/** Create a floating-point field. */
	float(): FieldBuilder<number>
	/** Create a boolean field (stored as INTEGER 0/1). */
	boolean(): FieldBuilder<boolean>
	/** Create a timestamp field (stored as INTEGER epoch ms). */
	timestamp(): FieldBuilder<Date>
	/** Create a date-only string field (ISO 8601). */
	date(): FieldBuilder<string>
	/** Create a JSON field (stored as serialized TEXT). */
	json<T = unknown>(): FieldBuilder<T>
	/** Create an enum field constrained to the given string values. */
	enum<TValue extends string>(...values: TValue[]): FieldBuilder<TValue>
	/** Create a UUID field (validated UUID v4 format). */
	uuid(): FieldBuilder<string>
	/** Create a ULID field (26-character lexicographically sortable string). */
	ulid(): FieldBuilder<string>
	/** Create a binary field (stored as BLOB). */
	bytes(): FieldBuilder<Uint8Array>
}

function plainField<T = unknown>(kind: FieldKind): FieldDescriptor<T> {
	return {
		kind,
		optional: false,
		hasDefault: false,
		unique: false,
		indexed: false,
		primaryKey: false,
		autoincrement: false,
	}
}

function scalar<T>(kind: FieldKind): FieldBuilder<T> {
	return makeBuilder<T>(plainField<T>(kind))
}

/** Construct a fresh field API. Each `defineModel` call gets its own. */
export function makeFieldApi(): FieldApi {
	return {
		id(strategy: IdStrategy = "uuid"): FieldBuilder<string> {
			if (strategy === "autoincrement") {
				return makeBuilder<string>({
					...plainField("integer"),
					primaryKey: true,
					autoincrement: true,
				})
			}
			return makeBuilder<string>({ ...plainField(strategy), primaryKey: true })
		},
		string: () => scalar<string>("string"),
		text: () => scalar<string>("text"),
		integer: () => scalar<number>("integer"),
		float: () => scalar<number>("float"),
		boolean: () => scalar<boolean>("boolean"),
		timestamp: () => scalar<Date>("timestamp"),
		date: () => scalar<string>("date"),
		json: <T = unknown>() => scalar<T>("json"),
		enum: <TValue extends string>(...values: TValue[]) =>
			makeBuilder<TValue>({ ...plainField<TValue>("enum"), enumValues: values }),
		uuid: () => scalar<string>("uuid"),
		ulid: () => scalar<string>("ulid"),
		bytes: () => scalar<Uint8Array>("bytes"),
	}
}
