// B012b — seeding engine (drizzle-seed hidden behind @kwiva/data).

import { beforeEach, describe, expect, test } from "bun:test"

import { createDatabase } from "./db.js"
import { defineModel, resetModels } from "./define-model.js"
import { defineSeeder, resetDatabase, runSeed, runSeeders, schemaFromModels } from "./seed.js"

const Widget = defineModel("seed_widget", (f) => ({
	title: f.string(),
	done: f.boolean().default(false),
}))

function count(db: ReturnType<typeof createDatabase>, table: string): number {
	const rows = db.raw<{ c: number }>(`select count(*) as c from ${table}`)
	return rows[0]?.c ?? 0
}

beforeEach(() => {
	resetModels()
})

describe("B012b seed engine", () => {
	test("runSeed inserts the requested count", async () => {
		const db = createDatabase(":memory:")
		db.sync([Widget])
		await runSeed(db, schemaFromModels([Widget]), { count: 3, seed: 42 })
		expect(count(db, "seed_widget")).toBe(3)
		db.close()
	})

	test("resetDatabase truncates seeded tables", async () => {
		const db = createDatabase(":memory:")
		db.sync([Widget])
		await runSeed(db, schemaFromModels([Widget]), { count: 5, seed: 1 })
		expect(count(db, "seed_widget")).toBe(5)
		await resetDatabase(db, schemaFromModels([Widget]))
		expect(count(db, "seed_widget")).toBe(0)
		db.close()
	})

	test("defineSeeder + runSeeders composes app seed logic", async () => {
		const db = createDatabase(":memory:")
		db.sync([Widget])
		const seeder = defineSeeder("widgets", async ({ db: seedDb, schema }) => {
			await runSeed(seedDb, schema, { count: 2, seed: 7 })
		})
		await runSeeders([seeder], db, schemaFromModels([Widget]))
		expect(seeder.name).toBe("widgets")
		expect(count(db, "seed_widget")).toBe(2)
		db.close()
	})
})
