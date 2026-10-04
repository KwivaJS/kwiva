// @kwiva/data — models, query builder, transactions. See docs/framework/foundation/03.
// The Drizzle/SQLite engine is hidden behind this surface (ADR-0016).
//
// Public surface:
// - `defineModel` + the `Model` runtime (Eloquent-grade query + CRUD)
// - `KwivaCollection` (array-compatible collection helpers)
// - serialization (`hidden`/`visible`/`appends`/computed)
// - relation write handles (`row.relation(...)`)
// - scopes, hooks/observers, transactions, migrations, seeders

export {
	defineModel,
	models,
	syncModels,
	resetModels,
	type Model,
	type ModelObserver,
	type DefineModelOptions,
	type InferRow,
} from "./define-model.js"

export { ModelNotFoundError, MultipleRecordsFoundError, UnknownRelationError } from "./errors.js"

export { scanModels, type ScanOptions } from "./scan.js"

export {
	db,
	createDatabase,
	KwivaDatabase,
	type QueryContext,
} from "./db.js"

export {
	QueryBuilder,
	UnknownFieldError,
	primaryKeyField,
	hydrateRow,
	updateModel,
	deleteModel,
	restoreModel,
	type Paginated,
	type SimplePaginated,
	type CursorPaginated,
	type Row,
	type WhereOperator,
	type GlobalScope,
	type InstanceRow,
	type InstanceMethods,
	type ModelHandle,
	type Registry,
} from "./query-builder.js"

export { Conditions } from "./query-conditions.js"

export { KwivaCollection, collect, type CollectionKey } from "./collection.js"

export {
	serializeRow,
	serializeRows,
	applyComputed,
	type SerializeOptions,
} from "./serialization.js"

export {
	createRelationHandle,
	type RelationHandle,
	type BelongsToHandle,
	type HasManyHandle,
	type BelongsToManyHandle,
} from "./model-relations.js"

export { createTableStatements, dropTableStatement, buildTable, allColumns } from "./drizzle-adapter.js"

export {
	schemaFromModels,
	runSeed,
	resetDatabase,
	seedGenerators,
	defineSeeder,
	runSeeders,
	type SeedSchema,
	type SeedOptions,
	type SeedHandle,
	type Seeder,
	type SeederContext,
} from "./seed.js"

export {
	DEFAULT_MIGRATIONS_FOLDER,
	migrationsFolder,
	runMigrations,
	generateMigrations,
	generateMigrationsFromIR,
	type MigrateOptions,
	type GenerateOptions,
	type IRMigrationResult,
} from "./migrate.js"
