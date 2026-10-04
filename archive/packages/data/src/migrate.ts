// Migrations engine (drizzle-kit is the hidden engine, ADR-0016).
//   generate → drizzle-kit `generate` (SQL migration files from a schema)
//   run      → drizzle-orm's bun-sqlite migrator applies them
// App code never imports drizzle-kit/drizzle-orm; it uses `kwiva db:*`.

import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { migrate } from "drizzle-orm/bun-sqlite/migrator"

import type { KwivaDatabase } from "./db.js"
import { createTableStatements } from "./drizzle-adapter.js"
import type { Model } from "./define-model.js"

/** The default migrations output folder, relative to the project root. */
export const DEFAULT_MIGRATIONS_FOLDER = "storage/migrations"

/**
 * Resolve the migrations folder for a project.
 *
 * @param cwd - The project root (defaults to `process.cwd()`).
 * @returns The absolute migrations folder path.
 */
export function migrationsFolder(cwd: string = process.cwd()): string {
	return join(cwd, DEFAULT_MIGRATIONS_FOLDER)
}

/**
 * Options for `runMigrations`.
 *
 * @see runMigrations
 */
export interface MigrateOptions {
	/** The migrations folder (default `storage/migrations`). */
	migrationsFolder?: string
	/** The migrations bookkeeping table (default `__drizzle_migrations`). */
	migrationsTable?: string
}

/**
 * Apply pending SQL migrations to the database.
 *
 * @param db - The Kwiva database.
 * @param options - Folder/table overrides.
 */
export function runMigrations(db: KwivaDatabase, options: MigrateOptions = {}): void {
	const config: { migrationsFolder: string; migrationsTable?: string } = {
		migrationsFolder: options.migrationsFolder ?? migrationsFolder(),
	}
	if (options.migrationsTable !== undefined) config.migrationsTable = options.migrationsTable
	migrate(db.drizzle, config)
}

/**
 * Options for `generateMigrations`.
 *
 * @see generateMigrations
 */
export interface GenerateOptions {
	/** The project root (defaults to `process.cwd()`). */
	cwd?: string
	/** Path to the drizzle schema file (default `.kwiva/drizzle-schema.ts`). */
	schema?: string
	/** Output folder (default `storage/migrations`). */
	out?: string
	/** Migration name. */
	name?: string
}

/**
 * Generate SQL migration files from a drizzle schema using drizzle-kit.
 *
 * Requires a schema file (default `.kwiva/drizzle-schema.ts`, produced by the
 * build/CLI from the model IR). drizzle-kit is dynamically imported so it stays
 * a build-time-only engine.
 *
 * @param options - Schema/out/name options.
 * @returns The drizzle-kit `generate` result.
 */
export async function generateMigrations(options: GenerateOptions = {}): Promise<unknown> {
	const cwd = options.cwd ?? process.cwd()
	const schema = options.schema ?? join(cwd, ".kwiva", "drizzle-schema.ts")
	const out = options.out ?? migrationsFolder(cwd)
	const generate = await loadGenerate()
	const input: Record<string, unknown> = { dialect: "sqlite", schema, out }
	if (options.name !== undefined) input.name = options.name
	return generate(input as never)
}

async function loadGenerate(): Promise<(opts: never) => Promise<unknown>> {
	const mod = (await import("drizzle-kit/cli")) as { generate: (opts: never) => Promise<unknown> }
	return mod.generate
}

/**
 * Result of an IR-based migration generation.
 *
 * @see generateMigrationsFromIR
 */
export interface IRMigrationResult {
	/** The generated migration folder. */
	folder: string
	/** The number of statements emitted. */
	statements: number
}

/**
 * Generate a drizzle-v1-layout migration folder from the model IR.
 *
 * Used when the app has no hand-authored drizzle schema file: Kwiva's own
 * IR→DDL generator (the same one `syncModels` uses) is the source of truth,
 * and the output is applied by drizzle-orm's migrator via `runMigrations`.
 *
 * Layout: `<out>/<yyyyMMddHHmmss>_<name>/migration.sql`, statements separated
 * by `--> statement-breakpoint` (matching drizzle-kit v1).
 *
 * @param models - The models to emit.
 * @param options - Output folder + migration name.
 * @returns The generated folder + statement count.
 */
export function generateMigrationsFromIR(
	models: Iterable<Model>,
	options: { cwd?: string; out?: string; name?: string } = {},
): IRMigrationResult {
	const out = options.out ?? migrationsFolder(options.cwd)
	const name = options.name ?? "init"
	const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14)
	const folder = join(out, `${stamp}_${name}`)
	mkdirSync(folder, { recursive: true })

	const statements: string[] = []
	for (const model of models) {
		for (const statement of createTableStatements(model.ir)) statements.push(statement.trim())
	}
	writeFileSync(join(folder, "migration.sql"), `${statements.join("\n--> statement-breakpoint\n")}\n`, "utf8")
	return { folder, statements: statements.length }
}
