// @kwiva/schema — the field DSL and model IR. Leaf package (ADR-0017).
// See docs/framework/foundation/03-data-layer-models.md.

export {
	IR_VERSION,
	TIMESTAMP_FIELDS,
	SOFT_DELETE_FIELD,
	AUDIT_FIELDS,
	compileModel,
	resolveModelIR,
	type FieldIR,
	type RelationIR,
	type IndexIR,
	type ModelOptionsIR,
	type ModelIR,
	type ModelIndex,
	type ModelOptions,
	type ModelCacheRule,
	type ModelRateLimitRule,
	type ModelHooks,
	type ModelHookContext,
	type ModelAttribute,
	type ModelScope,
	type PendingRelation,
	type CompiledModel,
	type FieldsApi,
	type FieldsFactory,
} from "./ir.js"

export {
	makeFieldApi,
	type FieldApi,
	type FieldBuilder,
	type FieldDescriptor,
	type FieldKind,
	type IdStrategy,
	type OptionalFieldBuilder,
} from "./fields.js"

export {
	makeRelationApi,
	isRelationBuilder,
	type ModelLike,
	type ModelRef,
	type RelationBuilder,
	type RelationDescriptor,
	type RelationKind,
	type RelationApi,
} from "./relations.js"

export {
	isStandardSchema,
	validateSync,
	type FieldConstraints,
	type InferStandard,
	type SchemaIssue,
	type StandardSchema,
	type ValidateResult,
	type ValidationChain,
} from "./validation.js"
