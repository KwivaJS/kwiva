// Kwiva's convention lint gates (ADR-0013). These run as part of `kwiva check`
// on bootstrapped app projects (starter/example code), enforcing the framework
// conventions mechanically. They are pure functions over `(file, source)` so
// they can be unit-tested without spawning oxlint.
//
// The oxc/oxlint engine is the underlying linter; these gates are Kwiva's
// opinionated rules layered on top (and are portable to oxlint JS plugins).

/** A single lint finding. */
export interface LintViolation {
	/** The file path (relative to the checked root). */
	file: string
	/** 1-based line number (0 when unknown). */
	line: number
	/** The rule id. */
	rule: string
	/** Human-readable explanation. */
	message: string
}

/** A pure convention rule. */
export type LintRule = (file: string, source: string) => LintViolation[]

/**
 * Engine modules that app code must never import directly (AGENTS.md hard
 * rule): each is hidden behind the single `@kwiva/*` package that wraps it.
 * UI libraries the app is meant to use directly (react, tailwindcss,
 * @base-ui/react) are intentionally absent.
 */
export const ENGINE_MODULES = [
	"drizzle-orm",
	"drizzle-kit",
	"drizzle-seed",
	"better-auth",
	"nitropack",
	"h3",
	"elysia",
	"vite",
	"viteplus",
	"@tanstack/react-query",
	"@tanstack/query-core",
	"@tanstack/react-router",
	"@tanstack/router-core",
	"@questpie",
	"unstorage",
	"crossws",
	"@logtape",
	"@clack",
] as const

const IGNORED_PATH_PARTS = ["node_modules", "/dist/", "/.kwiva/", "/.moon/"]

/** True when the path should be skipped entirely. */
export function isIgnored(file: string): boolean {
	const normalized = `/${file.replace(/\\/g, "/")}`
	return IGNORED_PATH_PARTS.some((part) => normalized.includes(part))
}

/** Extract every bare-module import specifier from source. */
export function importsOf(source: string): string[] {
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

function lineOf(source: string, index: number): number {
	return source.slice(0, index).split("\n").length
}

function isEngineModule(specifier: string): boolean {
	return ENGINE_MODULES.some((engine) => specifier === engine || specifier.startsWith(`${engine}/`))
}

/**
 * `no-engine-imports` — app code must import engines only via `@kwiva/*`.
 */
export const noEngineImports: LintRule = (file, source) => {
	if (isIgnored(file)) return []
	// The scan only applies to app code (src/). Package internals are audited
	// separately by test/functionality/no-engine-imports.test.ts.
	if (!/(^|\/)src\//.test(file)) return []
	const violations: LintViolation[] = []
	for (const match of source.matchAll(/(?:from\s+["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\))/g)) {
		const specifier = match[1] ?? match[2]
		if (specifier === undefined || !isEngineModule(specifier)) continue
		violations.push({
			file,
			line: lineOf(source, match.index ?? 0),
			rule: "no-engine-imports",
			message: `import of engine "${specifier}" — import it via the owning @kwiva/* package instead`,
		})
	}
	return violations
}

/**
 * `no-raw-fetch-in-loaders` — page loaders must use the typed client, not fetch.
 */
export const noRawFetchInLoaders: LintRule = (file, source) => {
	const normalized = file.replace(/\\/g, "/")
	if (!/(^|\/)ui\//.test(normalized) || !/\/pages?\//.test(normalized)) return []
	if (!/\bloader\b/.test(source)) return []
	const violations: LintViolation[] = []
	for (const match of source.matchAll(/(?<![.\w])fetch\s*\(/g)) {
		violations.push({
			file,
			line: lineOf(source, match.index ?? 0),
			rule: "no-raw-fetch-in-loaders",
			message: "bare fetch() inside a page loader — use the generated typed client (@kwiva/client)",
		})
	}
	return violations
}

/**
 * `no-secrets-in-client` — only `KWIVA_PUBLIC_*` env vars may reach UI code.
 */
export const noSecretsInClient: LintRule = (file, source) => {
	const normalized = file.replace(/\\/g, "/")
	if (!/(^|\/)ui\//.test(normalized)) return []
	const violations: LintViolation[] = []
	for (const match of source.matchAll(/(?:process\.env|import\.meta\.env)\.([A-Z0-9_]+)/g)) {
		const name = match[1] as string
		if (name.startsWith("KWIVA_PUBLIC_")) continue
		violations.push({
			file,
			line: lineOf(source, match.index ?? 0),
			rule: "no-secrets-in-client",
			message: `non-public env var ${name} referenced in client code — only KWIVA_PUBLIC_* may cross to the client`,
		})
	}
	return violations
}

const DEFINEX_DIRS = [
	"app/models",
	"app/http/controllers",
	"app/http/middleware",
	"app/jobs",
	"app/tasks",
	"app/events",
	"app/policies",
]

/**
 * `defineX-file-conventions` — each file in a defineX directory exports exactly
 * one matching `defineX(...)` default export.
 */
export const defineXFileConventions: LintRule = (file, source) => {
	const normalized = file.replace(/\\/g, "/")
	const dir = DEFINEX_DIRS.find((candidate) => normalized.includes(`/${candidate}/`))
	if (dir === undefined) return []
	const matches = [...source.matchAll(/\bdefine[A-Z]\w*\s*\(/g)]
	if (matches.length === 1) return []
	return [
		{
			file,
			line: matches[0] !== undefined ? lineOf(source, matches[0].index ?? 0) : 1,
			rule: "defineX-file-conventions",
			message:
				matches.length === 0
					? `${dir} files must export a defineX(...) factory (none found)`
					: `${dir} files must export exactly one defineX(...) factory (found ${matches.length})`,
		},
	]
}

/**
 * `lowercase-paths` — file names must be lowercase (kebab-case).
 */
export const lowercasePaths: LintRule = (file) => {
	const base = file.replace(/\\/g, "/").split("/").pop() ?? file
	if (base === base.toLowerCase()) return []
	return [
		{
			file,
			line: 1,
			rule: "lowercase-paths",
			message: `file name "${base}" must be lowercase`,
		},
	]
}

/** All convention rules, in reporting order. */
export const LINT_RULES: LintRule[] = [
	noEngineImports,
	noRawFetchInLoaders,
	noSecretsInClient,
	defineXFileConventions,
	lowercasePaths,
]

/**
 * Run every convention rule over the given files.
 *
 * @param files - `{ path, source }` entries.
 * @returns All violations, sorted by file then line.
 */
export function runLintRules(files: Iterable<{ path: string; source: string }>): LintViolation[] {
	const violations: LintViolation[] = []
	for (const file of files) {
		for (const rule of LINT_RULES) violations.push(...rule(file.path, file.source))
	}
	return violations.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
}
