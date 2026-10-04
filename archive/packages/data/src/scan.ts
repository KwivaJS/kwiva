// File-scan discovery of models (`src/app/models/*.ts`). Each module's default
// export is registered (defineModel registers on import). See
// docs/framework/application/01-project-structure.md.

import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"

import type { Model } from "./define-model.js"

export interface ScanOptions {
	/** Base directory; defaults to `process.cwd()`. */
	cwd?: string
	/** Models directory relative to `cwd`; defaults to `src/app/models`. */
	dir?: string
}

function isModel(value: unknown): value is Model {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as { name?: unknown }).name === "string" &&
		typeof (value as { create?: unknown }).create === "function" &&
		"ir" in value
	)
}

/** Import every model module found and return the discovered `Model`s. */
export async function scanModels(options: ScanOptions = {}): Promise<Model[]> {
	const cwd = options.cwd ?? process.cwd()
	const base = resolve(cwd, options.dir ?? "src/app/models")
	if (!existsSync(base)) return []

	const glob = new Bun.Glob("*.ts")
	const found: Model[] = []
	for await (const entry of glob.scan({ cwd: base, absolute: true })) {
		if (entry.endsWith(".test.ts") || entry.endsWith(".d.ts")) continue
		const module = (await import(pathToFileURL(entry).href)) as { default?: unknown; model?: unknown }
		const candidate = module.default ?? module.model
		if (isModel(candidate)) found.push(candidate)
	}
	return found
}
