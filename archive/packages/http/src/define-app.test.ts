// B012 — defineApp kernel + boot sequence (against the real 01-todo-app example).

import { afterAll, describe, expect, test } from "bun:test"
import { mkdtemp, mkdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { defineApp } from "./define-app.js"

const EXAMPLE_CWD = fileURLToPath(new URL("../../../examples/01-todo-app", import.meta.url))

const bootedApps: Array<{ stop(): Promise<void> }> = []
afterAll(async () => {
	for (const app of bootedApps) await app.stop()
	delete process.env.DATABASE_URL
})

describe("B012 defineApp + boot", () => {
	test("compose() builds a handler without booting", async () => {
		const handler = defineApp({}).compose()
		const res = await handler(new Request("http://x/nope"))
		expect(res.status).toBe(404)
	})

	test("boots the 01-todo-app example through the full sequence", async () => {
		const app = defineApp({})
		const booted = await app.boot({ cwd: EXAMPLE_CWD, listen: false })
		bootedApps.push(booted)

		expect(booted.models.map((model) => model.name)).toContain("todos")
		expect(booted.apiPrefix).toBe("/api")
		expect(booted.config.modules.map((m) => m.module.domain).sort()).toEqual([
			"api",
			"app",
			"auth",
			"server",
			"tenancy",
		])

		const list = await booted.handler(new Request("http://x/api/todos"))
		expect(list.status).toBe(200)

		const created = await booted.handler(
			new Request("http://x/api/todos", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ title: "Booted" }),
			}),
		)
		expect(created.status).toBe(201)
		const body = (await created.json()) as { title?: string }
		expect(body.title).toBe("Booted")
	})

	test("fails fast with the missing-env table", async () => {
		delete process.env.DATABASE_URL
		const cwd = await mkdtemp(join(tmpdir(), "kwiva-boot-"))
		await mkdir(join(cwd, "src", "config"), { recursive: true })
		await writeFile(join(cwd, "kwiva.config.ts"), `export default { __kwivaConfig: true, load: './src/config' }\n`)
		await writeFile(
			join(cwd, "src", "config", "database.ts"),
			`export default { __kwivaConfigModule: true, domain: 'database', defaults: {}, env: { url: 'DATABASE_URL' } }\n`,
		)

		const app = defineApp({ models: [] })
		await expect(app.boot({ cwd, listen: false })).rejects.toThrow(/Missing required environment variables/)
	})
})
