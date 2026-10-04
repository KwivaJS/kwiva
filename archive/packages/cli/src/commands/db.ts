// `db:*` commands — migrations + seeding, powered by the hidden
// drizzle-kit/drizzle-orm/drizzle-seed engines inside @kwiva/data.
// See docs/framework/data/01-database.md.

import { config, bootConfig } from "@kwiva/config"
import {
	createDatabase,
	generateMigrationsFromIR,
	migrationsFolder,
	resetDatabase,
	runMigrations,
	runSeed,
	scanModels,
	schemaFromModels,
	type Model,
} from "@kwiva/data"

import { register } from "../router.js"

async function loadProject(cwd: string): Promise<{ db: ReturnType<typeof createDatabase>; models: Model[] }> {
	await bootConfig(cwd)
	const url = config<string>("database.url") ?? ":memory:"
	const db = createDatabase(url)
	const scanned = await scanModels({ cwd })
	// Ensure tables exist for seeding/reset (IR-push) before any seeding.
	db.sync(scanned)
	return { db, models: scanned }
}

register("db:generate", {
	description: "generate SQL migrations from the model IR",
	async handler({ flags, positional }) {
		const cwd = process.cwd()
		await bootConfig(cwd)
		const scanned = await scanModels({ cwd })
		const name = positional[0] ?? "init"
		const result = generateMigrationsFromIR(scanned, {
			cwd,
			out: migrationsFolder(cwd),
			name,
		})
		process.stdout.write(
			`generated ${result.statements} statement(s) in ${result.folder}\n`,
		)
		if (flags.json) process.stdout.write(`${JSON.stringify(result)}\n`)
		return 0
	},
})

register("db:migrate", {
	description: "apply pending SQL migrations",
	async handler({ flags }) {
		const cwd = process.cwd()
		const { db } = await loadProject(cwd)
		runMigrations(db, { migrationsFolder: migrationsFolder(cwd) })
		process.stdout.write("migrations applied\n")
		if (flags.json) process.stdout.write(`${JSON.stringify({ ok: true })}\n`)
		db.close()
		return 0
	},
})

register("db:seed", {
	description: "seed the database with deterministic fake data",
	async handler({ flags, positional }) {
		const cwd = process.cwd()
		const { db, models } = await loadProject(cwd)
		const count = positional[0] !== undefined ? Number(positional[0]) : 10
		await runSeed(db, schemaFromModels(models), { count })
		process.stdout.write(`seeded ${models.length} model(s) with ${count} row(s) each\n`)
		if (flags.json) process.stdout.write(`${JSON.stringify({ models: models.length, count })}\n`)
		db.close()
		return 0
	},
})

register("db:reset", {
	description: "truncate all model tables",
	async handler() {
		const cwd = process.cwd()
		const { db, models } = await loadProject(cwd)
		await resetDatabase(db, schemaFromModels(models))
		process.stdout.write(`reset ${models.length} model(s)\n`)
		db.close()
		return 0
	},
})

register("db:check", {
	description: "report pending migration drift (stub until B020)",
	handler({ flags }) {
		const cwd = process.cwd()
		process.stdout.write(`migrations folder: ${migrationsFolder(cwd)}\n`)
		if (flags.json) process.stdout.write(`${JSON.stringify({ ok: true, stub: true })}\n`)
		return 0
	},
})
