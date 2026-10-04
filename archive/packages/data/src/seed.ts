// Seeding engine (drizzle-seed is the hidden engine, ADR-0016).
// Generators + refinements: https://orm.drizzle.team/docs/seed-overview
//
// App code never imports drizzle-seed; it uses `defineSeeder` + `kwiva db:seed`.

import { getGeneratorsFunctions, reset as drizzleReset, seed as drizzleSeed } from "drizzle-seed"

import type { KwivaDatabase } from "./db.js"
import { buildTable } from "./drizzle-adapter.js"
import type { Model } from "./define-model.js"

/**
 * The seed schema: a map of model name → drizzle table object.
 *
 * @see schemaFromModels
 */
export type SeedSchema = Record<string, unknown>

/**
 * Options forwarded to drizzle-seed.
 *
 * @see runSeed
 */
export interface SeedOptions {
	/** Rows per table (default 10). */
	count?: number
	/** Deterministic seed for reproducible data. */
	seed?: number
	/** Any additional drizzle-seed option. */
	[key: string]: unknown
}

/**
 * The drizzle-seed result: a thenable exposing `.refine(...)`.
 *
 * @see runSeed
 */
export interface SeedHandle extends Promise<unknown> {
	refine(refine: (generators: unknown) => unknown): Promise<unknown>
}

/**
 * Build a drizzle-seed schema from model objects.
 *
 * @param models - The models to include.
 * @returns A `{ [name]: table }` schema.
 */
export function schemaFromModels(models: Iterable<Model>): SeedSchema {
	const schema: SeedSchema = {}
	for (const model of models) schema[model.name] = buildTable(model.ir)
	return schema
}

/**
 * Seed the database from a schema (drizzle-seed).
 *
 * ```ts
 * await runSeed(db, schemaFromModels(models()), { count: 20, seed: 42 })
 * ```
 *
 * @param db - The Kwiva database.
 * @param schema - The schema (see `schemaFromModels`).
 * @param options - Count/seed options.
 * @returns A `SeedHandle` (thenable, with `.refine`).
 */
export function runSeed(db: KwivaDatabase, schema: SeedSchema, options: SeedOptions = {}): SeedHandle {
	return drizzleSeed(db.drizzle as never, schema as never, options as never) as unknown as SeedHandle
}

/**
 * Truncate the schema's tables.
 *
 * @param db - The Kwiva database.
 * @param schema - The schema to reset.
 * @returns A promise.
 */
export function resetDatabase(db: KwivaDatabase, schema: SeedSchema): Promise<unknown> {
	return drizzleReset(db.drizzle as never, schema as never) as unknown as Promise<unknown>
}

/** The drizzle-seed generator `funcs` passed to `.refine(...)`. */
export function seedGenerators(): ReturnType<typeof getGeneratorsFunctions> {
	return getGeneratorsFunctions()
}

/**
 * A named seeder unit, composing app-level seed logic.
 *
 * @see defineSeeder
 */
export interface Seeder {
	/** The seeder name. */
	readonly name: string
	/** Run the seeder. */
	run(ctx: SeederContext): void | Promise<void>
}

/**
 * Options for `defineSeeder`.
 *
 * @see defineSeeder
 */
export interface SeederContext {
	/** The Kwiva database. */
	db: KwivaDatabase
	/** The seed schema. */
	schema: SeedSchema
	/** drizzle-seed generators (`f.email()`, `f.fullName()`, ...). */
	f: ReturnType<typeof getGeneratorsFunctions>
}

/**
 * Define a named seeder.
 *
 * ```ts
 * export default defineSeeder('demo', async ({ db, schema }) => {
 *   await runSeed(db, schema, { count: 50, seed: 1 })
 * })
 * ```
 *
 * @param name - The seeder name.
 * @param run - The seeder body.
 * @returns A `Seeder`.
 */
export function defineSeeder(name: string, run: (ctx: SeederContext) => void | Promise<void>): Seeder {
	return { name, run }
}

/**
 * Run a list of seeders in order.
 *
 * @param seeders - The seeders.
 * @param db - The Kwiva database.
 * @param schema - The seed schema.
 */
export async function runSeeders(seeders: Iterable<Seeder>, db: KwivaDatabase, schema: SeedSchema): Promise<void> {
	const f = seedGenerators()
	for (const seeder of seeders) await seeder.run({ db, schema, f })
}
