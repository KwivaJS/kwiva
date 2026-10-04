// Wave C — make:* generator coverage (13 generators).

import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { commands } from "../router.js"
import { scaffoldMigration, scaffoldMiddleware, scaffoldPolicy } from "./make.js"

describe("Wave C make:* generators", () => {
	test("registers at least 13 make:* commands", () => {
		const makes = [...commands().keys()].filter((name) => name.startsWith("make:"))
		expect(makes.length).toBeGreaterThanOrEqual(13)
		for (const name of ["make:middleware", "make:policy", "make:job", "make:task", "make:event", "make:service", "make:seeder", "make:factory", "make:test", "make:migration"]) {
			expect(makes).toContain(name)
		}
	})

	test("scaffolds middleware, policy, and a SQL migration", async () => {
		const cwd = await mkdtemp(join(tmpdir(), "kwiva-make-"))
		expect((await scaffoldMiddleware("auth", { cwd })).created).toBe(true)
		expect((await scaffoldPolicy("post.publish", { cwd })).created).toBe(true)
		const migration = await scaffoldMigration("add-status", { cwd })
		expect(migration.created).toBe(true)
		expect(migration.path.endsWith(".sql")).toBe(true)
	})
})
