// B010 — no-engine-imports audit (ADR-0013's grep/AST check, pre-oxlint).
//
// Hard rule (AGENTS.md): engines are hidden behind the single @kwiva/* package
// that wraps each. App code (examples/) must import only @kwiva/*; engine
// packages may only be imported from inside their owning package.

import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"

/** Engine module → the package directories allowed to import it. */
const ENGINE_OWNERS: Record<string, string[]> = {
	"@logtape/logtape": ["packages/core"],
	"@logtape/pretty": ["packages/core"],
	"@logtape/redaction": ["packages/core"],
	"@clack/core": ["packages/cli"],
	"@clack/prompts": ["packages/cli"],
	"drizzle-orm": ["packages/data"],
	"drizzle-kit": ["packages/data"],
	"drizzle-seed": ["packages/data"],
	"bun:sqlite": ["packages/data"],
	pluralize: ["packages/data", "packages/cli"],
	ulid: ["packages/data"],
	ufo: ["packages/http"],
	cookie: ["packages/http"],
	rou3: ["packages/http"],
	statuses: ["packages/http"],
	etag: ["packages/http"],
	fresh: ["packages/http"],
	accepts: ["packages/http"],
	destr: ["packages/http", "packages/client"],
	leven: ["packages/cli"],
	scule: ["packages/cli"],
	rolldown: ["packages/cli"],
	oxlint: ["packages/cli"],
	oxfmt: ["packages/cli"],
	"@standard-schema/spec": ["packages/schema"],
	nitropack: ["packages/http"],
	h3: ["packages/http"],
	"better-auth": ["packages/auth"],
	"@better-auth/drizzle-adapter": ["packages/auth"],
	"@better-auth/memory-adapter": ["packages/auth"],
	crossws: ["packages/http"],
	unstorage: ["packages/http"],
	"@tanstack/query-core": ["packages/react"],
	"@tanstack/react-query": ["packages/react"],
	"@tanstack/react-router": ["packages/react"],
	"@tanstack/router-core": ["packages/react", "packages/router"],
	"@tanstack/react-table": ["packages/ui"],
	"@tanstack/react-form": ["packages/ui"],
	"@mantine": ["packages/ui"],
	"@phosphor-icons/react": ["packages/ui"],
	recharts: ["packages/ui"],
	"@faker-js/faker": ["packages/testing"],
}

// Test files embed engine specifiers as fixtures (e.g. lint-rule violation
// samples), so they are not part of the app-facing import surface.
const IGNORED = ["node_modules", "\\dist\\", "/dist/", ".kwiva", ".moon", ".test.ts", ".test-d.ts"]

function owningEngine(specifier: string): string | undefined {
	for (const engine of Object.keys(ENGINE_OWNERS)) {
		if (specifier === engine || specifier.startsWith(`${engine}/`)) return engine
	}
	return undefined
}

/** Every bare-module specifier imported by a TS source file. */
function importsOf(source: string): string[] {
	const specifiers: string[] = []
	const patterns = [
		/from\s+["']([^"']+)["']/g,
		/import\s*\(\s*["']([^"']+)["']\s*\)/g,
		/^\s*import\s+["']([^"']+)["']/gm,
	]
	for (const pattern of patterns) {
		for (const match of source.matchAll(pattern)) {
			if (match[1] !== undefined) specifiers.push(match[1])
		}
	}
	return specifiers
}

async function sourceFiles(): Promise<string[]> {
	const files: string[] = []
	for (const root of ["packages", "examples"]) {
		const glob = new Bun.Glob("**/*.ts")
		for await (const entry of glob.scan({ cwd: root, absolute: false })) {
			const normalized = `${root}/${entry}`.replace(/\\/g, "/")
			if (IGNORED.some((part) => normalized.includes(part))) continue
			files.push(normalized)
		}
	}
	return files
}

describe("no-engine-imports", () => {
	test("engines are only imported by their owning @kwiva package", async () => {
		const violations: string[] = []
		for (const file of await sourceFiles()) {
			const source = await readFile(file, "utf8")
			for (const specifier of importsOf(source)) {
				const engine = owningEngine(specifier)
				if (engine === undefined) continue
				const owners = ENGINE_OWNERS[engine]!
				if (!owners.some((owner) => file.startsWith(`${owner}/`))) {
					violations.push(`${file} imports "${specifier}" (owner: ${owners.join(", ")})`)
				}
			}
		}
		expect(violations).toEqual([])
	})
})
