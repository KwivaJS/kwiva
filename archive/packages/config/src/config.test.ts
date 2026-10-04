// B012 — @kwiva/config: defineConfig overloads, precedence, env validation, loader.

import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { defineConfig, isConfigModule, isKwivaConfig } from "./define-config.js"
import { config, declaredEnv, env, formatMissingEnv, missingEnv, resolveConfig } from "./read.js"
import { loadConfig, resetConfigRegistry } from "./index.js"
import { registerConfigModule } from "./registry.js"

const DATABASE = defineConfig("database", {
	defaults: {
		driver: "sqlite",
		url: "sqlite://storage/database.db",
		pool: { max: 10 },
	},
	env: { url: "DATABASE_URL", driver: "DB_DRIVER" },
})

afterEach(() => {
	resetConfigRegistry()
	delete process.env.DATABASE_URL
	delete process.env.DB_DRIVER
})

describe("defineConfig", () => {
	test("module overload produces a branded ConfigModule", () => {
		expect(isConfigModule(DATABASE)).toBe(true)
		expect(DATABASE.domain).toBe("database")
		expect(DATABASE.defaults.driver).toBe("sqlite")
		expect(DATABASE.env.url).toBe("DATABASE_URL")
	})

	test("entry overload produces a branded KwivaConfig", () => {
		const entry = defineConfig({
			load: "./src/config",
			deploy: { preset: "node_server" },
			routes: { "/products/**": { isr: 300, cache: { tags: ["catalog"] } } },
		})
		expect(isKwivaConfig(entry)).toBe(true)
		expect(entry.deploy?.preset).toBe("node_server")
		expect(entry.routes?.["/products/**"]?.isr).toBe(300)
	})
})

describe("config() precedence", () => {
	test("reads folder defaults", () => {
		registerConfigModule(DATABASE, "src/config/database.ts")
		expect(config<string>("database.url")).toBe("sqlite://storage/database.db")
		expect(config<number>("database.pool.max")).toBe(10)
	})

	test("env override beats folder default", () => {
		registerConfigModule(DATABASE, "src/config/database.ts")
		process.env.DATABASE_URL = "postgres://env"
		expect(config<string>("database.url")).toBe("postgres://env")
	})

	test("inline beats folder default; env beats inline", () => {
		registerConfigModule(DATABASE, "src/config/database.ts")
		expect(resolveConfig<string>("database", "url", "sqlite://inline")).toBe("sqlite://inline")
		process.env.DATABASE_URL = "postgres://env"
		expect(resolveConfig<string>("database", "url", "sqlite://inline")).toBe("postgres://env")
	})

	test("unregistered domain reads undefined", () => {
		expect(config<string>("nope.key")).toBeUndefined()
	})
})

describe("env() validation", () => {
	test("declared + present returns the value", () => {
		registerConfigModule(DATABASE, "src/config/database.ts")
		process.env.DATABASE_URL = "postgres://x"
		expect(env("DATABASE_URL")).toBe("postgres://x")
	})

	test("undeclared var throws", () => {
		registerConfigModule(DATABASE, "src/config/database.ts")
		expect(() => env("NOT_DECLARED")).toThrow(/not declared/)
	})

	test("missing var is reported in the documented table", () => {
		registerConfigModule(DATABASE, "src/config/database.ts")
		const missing = missingEnv().map((entry) => entry.name).sort()
		expect(missing).toEqual(["DATABASE_URL", "DB_DRIVER"])
		const table = formatMissingEnv(missingEnv())
		expect(table).toContain("✗ Missing required environment variables:")
		expect(table).toContain("DATABASE_URL   (declared in src/config/database.ts)")
	})

	test("declaredEnv lists both mapped vars", () => {
		registerConfigModule(DATABASE, "src/config/database.ts")
		expect(declaredEnv().map((entry) => entry.name).sort()).toEqual(["DATABASE_URL", "DB_DRIVER"])
	})
})

describe("config-folder loader", () => {
	test("scans src/config/*.ts and registers modules", async () => {
		const cwd = await mkdtemp(join(tmpdir(), "kwiva-config-"))
		const dir = join(cwd, "src", "config")
		await import("node:fs/promises").then((fs) => fs.mkdir(dir, { recursive: true }))
		await writeFile(
			join(cwd, "kwiva.config.ts"),
			`export default { __kwivaConfig: true, load: './src/config' }\n`,
		)
		await writeFile(
			join(dir, "database.ts"),
			`export default { __kwivaConfigModule: true, domain: 'database', defaults: { url: 'x' }, env: {} }\n`,
		)
		await writeFile(
			join(dir, "app.ts"),
			`export default { __kwivaConfigModule: true, domain: 'app', defaults: { name: 'acme' }, env: {} }\n`,
		)

		const loaded = await loadConfig(cwd)
		expect(loaded.modules.map((m) => m.module.domain).sort()).toEqual(["app", "database"])
		expect(config<string>("app.name")).toBe("acme")
	})
})
