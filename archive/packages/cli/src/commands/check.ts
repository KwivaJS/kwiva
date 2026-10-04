// `kwiva check` — the app-side lint/format/typecheck gate (ADR-0013, ADR-0021).
//   1. oxfmt  — format check (+ --fix)
//   2. oxlint — lint engine
//   3. Kwiva convention gates (lint-rules.ts)
//   4. tsc    — typecheck
// This targets bootstrapped app projects (starter/example code), NOT the
// monorepo (whose gates are moon tasks + functionality tests).

import { join, resolve } from "node:path"

import { isIgnored, runLintRules, type LintViolation } from "../lint-rules.js"
import { register } from "../router.js"

/**
 * Options for `runCheck`.
 *
 * @see runCheck
 */
export interface CheckOptions {
	/** Project root (defaults to `process.cwd()`). */
	cwd?: string
	/** Apply fixes (oxfmt write, oxlint --fix). */
	fix?: boolean
	/** Run only the Kwiva convention gates (skip external tools). */
	external?: boolean
	/** Paths to check (defaults to `src`). */
	paths?: string[]
}

/** A result from an external tool invocation. */
export interface ToolResult {
	/** The tool name. */
	tool: string
	/** Whether the tool exited 0. */
	ok: boolean
	/** Combined stdout/stderr. */
	output: string
}

/**
 * The aggregate result of a `kwiva check` run.
 *
 * @see runCheck
 */
export interface CheckResult {
	/** Kwiva convention-gate violations. */
	violations: LintViolation[]
	/** External tool results (empty when `external: false`). */
	tools: ToolResult[]
	/** Whether everything passed. */
	ok: boolean
}

/** Discover `*.ts`/`*.tsx` files under the given paths, skipping ignored dirs. */
async function discoverFiles(cwd: string, paths: string[]): Promise<Array<{ path: string; source: string }>> {
	const files: Array<{ path: string; source: string }> = []
	const glob = new Bun.Glob("**/*.{ts,tsx}")
	for (const base of paths) {
		for await (const entry of glob.scan({ cwd: join(cwd, base), absolute: false })) {
			const relative = `${base}/${entry}`.replace(/\\/g, "/")
			if (isIgnored(relative)) continue
			files.push({ path: relative, source: await Bun.file(join(cwd, base, entry)).text() })
		}
	}
	return files
}

/** Resolve a locally-installed tool binary, falling back to `bunx`. */
function resolveTool(tool: string): string[] {
	const candidates = [
		join(resolve(import.meta.dir, "..", ".."), "node_modules", ".bin", `${tool}.exe`),
		join(resolve(import.meta.dir, "..", ".."), "node_modules", ".bin", tool),
	]
	for (const candidate of candidates) {
		if (Bun.file(candidate).size > 0) return [candidate]
	}
	return ["bunx", tool]
}

async function spawnTool(tool: string, args: string[], cwd: string): Promise<ToolResult> {
	try {
		const proc = Bun.spawn([...resolveTool(tool), ...args], {
			cwd,
			stdout: "pipe",
			stderr: "pipe",
		})
		const [stdout, stderr] = await Promise.all([
			new Response(proc.stdout).text(),
			new Response(proc.stderr).text(),
		])
		const code = await proc.exited
		return { tool, ok: code === 0, output: `${stdout}${stderr}`.trim() }
	} catch (error) {
		return { tool, ok: false, output: error instanceof Error ? error.message : String(error) }
	}
}

/**
 * Run the `kwiva check` pipeline.
 *
 * @param options - cwd/fix/external/paths options.
 * @returns The aggregate result.
 *
 * @see CheckResult
 */
export async function runCheck(options: CheckOptions = {}): Promise<CheckResult> {
	const cwd = options.cwd ?? process.cwd()
	const paths = options.paths ?? ["src"]
	const files = await discoverFiles(cwd, paths)
	const violations = runLintRules(files)

	const tools: ToolResult[] = []
	if (options.external ?? true) {
		if (options.fix) {
			tools.push(await spawnTool("oxfmt", paths, cwd))
			tools.push(await spawnTool("oxlint", ["--fix", ...paths], cwd))
		} else {
			tools.push(await spawnTool("oxfmt", ["--check", ...paths], cwd))
			tools.push(await spawnTool("oxlint", paths, cwd))
		}
		tools.push(await spawnTool("tsc", ["--noEmit"], cwd))
	}

	return {
		violations,
		tools,
		ok: violations.length === 0 && tools.every((tool) => tool.ok),
	}
}

register("check", {
	description: "format + lint + typecheck (oxfmt/oxlint/tsc + Kwiva gates)",
	async handler({ flags }) {
		const argv = process.argv.slice(2)
		const fix = argv.includes("--fix")
		const audit = argv.includes("--audit")
		const result = await runCheck({ fix })

		for (const violation of result.violations) {
			process.stderr.write(`${violation.file}:${violation.line}  ${violation.rule}  ${violation.message}\n`)
		}
		for (const tool of result.tools) {
			if (!tool.ok) process.stderr.write(`${tool.tool} failed:\n${tool.output}\n`)
		}
		if (audit) process.stderr.write("kwiva check --audit is a stub until v1.x\n")

		if (flags.json) {
			process.stdout.write(`${JSON.stringify({ ok: result.ok, violations: result.violations })}\n`)
		} else if (result.ok) {
			process.stdout.write(`kwiva check: ${result.violations.length} convention violation(s); all checks passed\n`)
		}
		return result.ok ? 0 : 1
	},
})
