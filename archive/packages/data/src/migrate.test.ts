// B012b — migrations engine: drizzle-orm's bun-sqlite migrator applies
// drizzle-kit-produced SQL migration files.

import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { createDatabase } from "./db.js"
import { runMigrations } from "./migrate.js"

async function makeMigrations(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "kwiva-migrations-"))
	// drizzle-kit v1 layout: one folder per migration named <timestamp>_<name>
	// containing `migration.sql` (statement-breakpoint separated).
	await mkdir(join(dir, "20260101000000_init"), { recursive: true })
	await writeFile(
		join(dir, "20260101000000_init", "migration.sql"),
		"create table mig_test (id text primary key, name text);\n",
	)
	return dir
}

describe("B012b migrations engine", () => {
	test("runMigrations applies pending SQL migrations", async () => {
		const dir = await makeMigrations()
		const db = createDatabase(":memory:")
		runMigrations(db, { migrationsFolder: dir })

		const tables = db.raw<{ name: string }>("select name from sqlite_master where type='table' and name='mig_test'")
		expect(tables.length).toBe(1)

		// idempotent: running again is a no-op
		runMigrations(db, { migrationsFolder: dir })
		expect(db.raw("select name from sqlite_master where name='mig_test'").length).toBe(1)
		db.close()
	})
})
