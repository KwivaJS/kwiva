// Standard-Schema validation wiring for the field DSL. See docs/framework/foundation/03.
//
// `@kwiva/schema` wraps valibot as the *default* validator (per foundation/03),
// but the public surface is engine-agnostic: `.validation()` accepts any
// Standard Schema (valibot, zod, arktype, typebox). The chainable builder
// returned to `.validation()` callbacks is a Kwiva-owned convenience over
// valibot and never leaks valibot types into app code.

import * as v from "valibot"
import type { StandardSchemaV1 } from "@standard-schema/spec"

/**
 * Serializable summary of the common constraints applied via `.validation()`.
 *
 * These constraints are extracted from the chainable builder (e.g. `.min(5)`
 * records `minLength: 5`) so they can be serialized into `FieldIR` and used
 * by downstream generators (OpenAPI, Studio forms, MCP tools).
 *
 * @see ValidationChain
 * @see FieldDescriptor
 */
export interface FieldConstraints {
	/** Minimum string length (`ValidationChain.min` on string fields). */
	minLength?: number
	/** Maximum string length (`ValidationChain.max` on string fields). */
	maxLength?: number
	/** Source of the regex applied via `ValidationChain.regex`. */
	pattern?: string
	/** Whether the field must be a valid email address. */
	email?: boolean
	/** Whether the field must be a valid URL. */
	url?: boolean
	/** Whether the field must be a valid UUID. */
	uuid?: boolean
	/** Minimum numeric value (`ValidationChain.min` on numeric fields). */
	min?: number
	/** Maximum numeric value (`ValidationChain.max` on numeric fields). */
	max?: number
	/** Whether the field must be an integer. */
	integer?: boolean
}

/**
 * The official Standard Schema (v1) contract (types-only dependency).
 *
 * Any conforming library's schemas — valibot, zod, arktype, typebox — are
 * assignable to this type. `@kwiva/schema` uses valibot as its *default*
 * validator, but the public surface is engine-agnostic.
 *
 * @typeParam TOutput - The validated (output) type of the schema.
 *
 * @see isStandardSchema
 * @see InferStandard
 * @see validateSync
 */
export type StandardSchema<TOutput = unknown> = StandardSchemaV1<unknown, TOutput>

/**
 * Extract the output type from a Standard Schema, if statically known.
 *
 * Falls back to `unknown` for schemas whose output type cannot be inferred
 * (e.g. raw `StandardSchema` instances without a generic argument).
 *
 * @typeParam TSchema - The schema type to inspect.
 *
 * @see StandardSchema
 */
export type InferStandard<TSchema> = TSchema extends StandardSchemaV1<infer _Input, infer Output>
	? Output
	: unknown

/**
 * Narrow `value` to a `StandardSchema` when it structurally matches the spec.
 *
 * The check verifies the presence of the `~standard.validate` function that
 * every conforming schema exposes.
 *
 * @param value - The candidate value to test.
 * @returns `true` when `value` is a conforming Standard Schema.
 */
export function isStandardSchema(value: unknown): value is StandardSchema<unknown> {
	return (
		typeof value === "object" &&
		value !== null &&
		"~standard" in value &&
		typeof (value as { "~standard": { validate?: unknown } })["~standard"]?.validate === "function"
	)
}

/**
 * Normalized validation issue (subset compatible with the Standard Schema spec).
 *
 * Each issue locates a problem at a `path` within the validated value and
 * provides a human-readable `message`.
 *
 * @see ValidateResult
 * @see validateSync
 */
export interface SchemaIssue {
	/** Path segments to the offending value (string keys, numeric indices). */
	path: Array<string | number>
	/** Human-readable description of the failure. */
	message: string
}

/**
 * Discriminated result of a synchronous validation.
 *
 * Either the validated value (on success) or the list of normalized issues
 * (on failure). Exactly one branch is present.
 *
 * @typeParam TOutput - The validated output type.
 *
 * @see validateSync
 * @see SchemaIssue
 */
export type ValidateResult<TOutput> =
	| { success: true; value: TOutput }
	| { success: false; issues: SchemaIssue[] }

/**
 * Validate `value` against a Standard Schema synchronously. Async schemas are
 * not supported by the M1 generated-route pipeline and throw.
 */
export function validateSync<TOutput>(
	schema: StandardSchema<TOutput>,
	value: unknown,
): ValidateResult<TOutput> {
	const outcome = schema["~standard"].validate(value)
	if (outcome instanceof Promise) {
		throw new Error("validateSync: schema returned a Promise; async validation is not supported here")
	}
	return normalizeOutcome<TOutput>(outcome)
}

function normalizeOutcome<TOutput>(outcome: unknown): ValidateResult<TOutput> {
	if (typeof outcome !== "object" || outcome === null) {
		return { success: false, issues: [{ path: [], message: "invalid validation result" }] }
	}
	const result = outcome as { value?: unknown; issues?: ReadonlyArray<unknown> | undefined }
	if (result.issues === undefined) {
		return { success: true, value: result.value as TOutput }
	}
	const issues: SchemaIssue[] = []
	for (const raw of result.issues) {
		issues.push({ path: issuePath(raw), message: issueMessage(raw) })
	}
	return { success: false, issues }
}

function issuePath(raw: unknown): Array<string | number> {
	const path = (raw as { path?: ReadonlyArray<unknown> }).path
	if (path === undefined) return []
	const out: Array<string | number> = []
	for (const segment of path) {
		if (segment === null || segment === undefined) continue
		if (typeof segment === "object" && "key" in segment) {
			const key = (segment as { key: unknown }).key
			if (typeof key === "string" || typeof key === "number") out.push(key)
		} else if (typeof segment === "string" || typeof segment === "number") {
			out.push(segment)
		}
	}
	return out
}

function issueMessage(raw: unknown): string {
	const message = (raw as { message?: unknown }).message
	return typeof message === "string" ? message : "invalid value"
}

// ---------------------------------------------------------------------------
// Chainable validation builder handed to `.validation((s) => …)` callbacks
// ---------------------------------------------------------------------------

/** The chainable builder passed to `.validation()`. Each method narrows/annotates
 * the field's inferred type by returning an updated chain. The chain *is* a
 * Standard Schema (its `~standard` delegates to the underlying valibot schema). */
export interface ValidationChain<T> {
	readonly constraints: FieldConstraints
	readonly schema: StandardSchema<T>

	min(n: number): ValidationChain<T>
	max(n: number): ValidationChain<T>
	nonEmpty(): ValidationChain<T>
	email(): ValidationChain<T>
	url(): ValidationChain<T>
	uuid(): ValidationChain<T>
	regex(pattern: RegExp): ValidationChain<T>
	integer(): ValidationChain<T>

	readonly "~standard": StandardSchema<T>["~standard"]
}

type AnyValibot = v.GenericSchema

/** `v.pipe` with the base schema widened to `GenericSchema` (the action's
 * generic parameters can't be inferred through the top type otherwise). */
function pipeInto(base: AnyValibot, ...actions: unknown[]): AnyValibot {
	return (v.pipe as unknown as (b: AnyValibot, ...a: unknown[]) => AnyValibot)(base, ...actions)
}

/** Options that customize how a validation chain interprets its constraints. */
export interface ChainOptions {
	/**
	 * When `true`, `min`/`max` are interpreted as *numeric value bounds*
	 * (e.g. `v.minValue(n)`) instead of string *lengths* (e.g. `v.minLength(n)`).
	 *
	 * Numeric fields (`integer`, `float`) enable this automatically.
	 */
	numeric?: boolean
}

/** Build a validation chain over a valibot base schema. Internal. */
export function makeValidationChain<T>(
	base: AnyValibot,
	options: ChainOptions = {},
	constraints: FieldConstraints = {},
): ValidationChain<T> {
	const numeric = options.numeric ?? false

	const extended = (next: AnyValibot, add: FieldConstraints): ValidationChain<T> =>
		makeValidationChain<T>(next, options, { ...constraints, ...add })

	const chain: ValidationChain<T> = {
		constraints,
		schema: toStandard<T>(base),
		min: (n) =>
			numeric
				? extended(pipeInto(base, v.minValue(n)), { min: n })
				: extended(pipeInto(base, v.minLength(n)), { minLength: n }),
		max: (n) =>
			numeric
				? extended(pipeInto(base, v.maxValue(n)), { max: n })
				: extended(pipeInto(base, v.maxLength(n)), { maxLength: n }),
		nonEmpty: () => extended(pipeInto(base, v.nonEmpty()), { minLength: 1 }),
		email: () => extended(pipeInto(base, v.email()), { email: true }),
		url: () => extended(pipeInto(base, v.url()), { url: true }),
		uuid: () => extended(pipeInto(base, v.uuid()), { uuid: true }),
		regex: (pattern) =>
			extended(pipeInto(base, v.regex(pattern)), { pattern: pattern.source }),
		integer: () => extended(pipeInto(base, v.integer()), { integer: true }),
		get "~standard"() {
			return toStandard<T>(base)["~standard"]
		},
	}
	return chain
}

function toStandard<T>(schema: AnyValibot): StandardSchema<T> {
	return schema as unknown as StandardSchema<T>
}

/** The valibot base schema for a given field kind. Internal to `@kwiva/schema`. */
export function baseSchemaForKind(kind: string, enumValues?: readonly string[]): AnyValibot {
	switch (kind) {
		case "string":
		case "text":
		case "date":
			return v.string()
		case "integer":
			return pipeInto(v.number(), v.integer())
		case "float":
			return v.number()
		case "boolean":
			return v.boolean()
		case "timestamp":
			return v.date()
		case "json":
			return v.any()
		case "enum":
			return v.picklist(enumValues ?? [])
		case "uuid":
			return pipeInto(v.string(), v.uuid())
		case "ulid":
			return pipeInto(v.string(), v.regex(/^[0-9A-HJKMNP-TV-Z]{26}$/))
		case "bytes":
			return v.instance(Uint8Array)
		default:
			return v.unknown()
	}
}

/** Re-export valibot's schema type for internal typing only. */
export type { AnyValibot }
