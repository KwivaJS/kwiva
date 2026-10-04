// B013 — Kwiva convention lint gates.

import { describe, expect, test } from "bun:test"

import {
	defineXFileConventions,
	lowercasePaths,
	noEngineImports,
	noRawFetchInLoaders,
	noSecretsInClient,
	runLintRules,
} from "./lint-rules.js"

describe("B013 no-engine-imports", () => {
	test("catches engine imports in app code", () => {
		const v = noEngineImports("src/app/models/todos.ts", `import { eq } from "drizzle-orm"\n`)
		expect(v).toHaveLength(1)
		expect(v[0]!.rule).toBe("no-engine-imports")
		expect(v[0]!.line).toBe(1)
	})

	test("catches namespace + subpath engine imports", () => {
		const v = noEngineImports("src/ui/page.tsx", `import { useQuery } from "@tanstack/react-query"\n`)
		expect(v).toHaveLength(1)
	})

	test("allows @kwiva imports and UI libraries", () => {
		const source = `import { defineModel } from "@kwiva/data"\nimport { useState } from "react"\n`
		expect(noEngineImports("src/app/models/todos.ts", source)).toHaveLength(0)
	})

	test("ignores non-src files", () => {
		expect(noEngineImports("scripts/gen.ts", `import "drizzle-orm"\n`)).toHaveLength(0)
	})
})

describe("B013 no-raw-fetch-in-loaders", () => {
	test("flags bare fetch in a page loader", () => {
		const source = `export const Route = { loader: async () => fetch('/api/todos') }\n`
		const v = noRawFetchInLoaders("src/ui/pages/index.tsx", source)
		expect(v).toHaveLength(1)
		expect(v[0]!.rule).toBe("no-raw-fetch-in-loaders")
	})

	test("allows client.fetch and non-page files", () => {
		expect(noRawFetchInLoaders("src/ui/pages/index.tsx", `loader: () => client.fetch('/x')`)).toHaveLength(0)
		expect(noRawFetchInLoaders("src/app/services/jobs.ts", `fetch('/x')`)).toHaveLength(0)
	})
})

describe("B013 no-secrets-in-client", () => {
	test("flags non-public env vars in UI code", () => {
		const v = noSecretsInClient("src/ui/widget.tsx", `const key = process.env.DATABASE_URL\n`)
		expect(v).toHaveLength(1)
		expect(v[0]!.rule).toBe("no-secrets-in-client")
	})

	test("allows KWIVA_PUBLIC_* and server files", () => {
		expect(noSecretsInClient("src/ui/widget.tsx", `const key = process.env.KWIVA_PUBLIC_STRIPE_KEY`)).toHaveLength(0)
		expect(noSecretsInClient("src/app/models/x.ts", `const key = process.env.DATABASE_URL`)).toHaveLength(0)
	})
})

describe("B013 defineX-file-conventions", () => {
	test("requires exactly one defineX export", () => {
		expect(defineXFileConventions("src/app/models/x.ts", `export default defineModel('x', () => ({}))`)).toHaveLength(0)
		const none = defineXFileConventions("src/app/models/x.ts", `export default {}`)
		expect(none).toHaveLength(1)
		const two = defineXFileConventions(
			"src/app/models/x.ts",
			`const a = defineModel('a', () => ({}))\nconst b = defineModel('b', () => ({}))`,
		)
		expect(two).toHaveLength(1)
	})

	test("ignores files outside defineX dirs", () => {
		expect(defineXFileConventions("src/lib/utils.ts", `export const x = 1`)).toHaveLength(0)
	})
})

describe("B013 lowercase-paths", () => {
	test("flags uppercase file names", () => {
		expect(lowercasePaths("src/app/models/Todos.ts", "")).toHaveLength(1)
		expect(lowercasePaths("src/app/models/todos.ts", "")).toHaveLength(0)
	})
})

describe("B013 runLintRules", () => {
	test("aggregates and sorts violations", () => {
		const violations = runLintRules([
			{ path: "src/ui/pages/Bad.tsx", source: `loader: () => fetch('/x')\nconst k = process.env.SECRET\n` },
		])
		const rules = violations.map((v) => v.rule)
		expect(rules).toContain("lowercase-paths")
		expect(rules).toContain("no-raw-fetch-in-loaders")
		expect(rules).toContain("no-secrets-in-client")
		expect(violations[0]!.file <= violations[violations.length - 1]!.file).toBe(true)
	})
})
