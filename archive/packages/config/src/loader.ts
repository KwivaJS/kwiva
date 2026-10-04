// The config-folder loader: scans `src/config/*.ts`, merges each module's
// defaults + declared env into the registry, and loads `kwiva.config.ts`.
// See application/03-configuration.md and platform/07-application-composition.md.

import { readdir } from "node:fs/promises"
import { join, relative, resolve } from "node:path"
import { pathToFileURL } from "node:url"

import { isConfigModule, isKwivaConfig, type ConfigModule, type KwivaConfig } from "./define-config.js"
import { assertEnv } from "./read.js"
import { registerConfigModule, resetConfigRegistry, type RegisteredConfigModule } from "./registry.js"

/**
 * The result of loading the config folder + entry file.
 *
 * @see loadConfig
 */
export interface LoadedConfig {
	/** The `kwiva.config.ts` entry, when present. */
	entry: KwivaConfig | null
	/** The registered config modules. */
	modules: RegisteredConfigModule[]
	/** The resolved config-folder path. */
	loadDir: string
}

/** True for files we should import as config modules. */
function isConfigFile(name: string): boolean {
	return name.endsWith(".ts") && !name.endsWith(".d.ts") && !name.endsWith(".test.ts")
}

/**
 * Import every `*.ts` module in a directory and register the config modules.
 *
 * @param dir - The absolute config-folder path.
 * @param cwd - The project root (for relative source labels).
 * @returns The registered modules.
 */
export async function loadConfigFolder(dir: string, cwd: string): Promise<RegisteredConfigModule[]> {
	const registered: RegisteredConfigModule[] = []
	let entries: Array<{ name: string; isFile(): boolean }>
	try {
		entries = await readdir(dir, { withFileTypes: true })
	} catch {
		return registered
	}
	const files = entries
		.filter((entry) => entry.isFile() && isConfigFile(entry.name))
		.map((entry) => entry.name)
		.sort()
	for (const file of files) {
		const filePath = join(dir, file)
		let module: { default?: unknown }
		try {
			module = (await import(pathToFileURL(filePath).href)) as { default?: unknown }
		} catch {
			// A compiled/standalone binary cannot import on-disk config modules
			// (they may reference packages not resolvable from cwd). Config is
			// then driven by env vars/defaults only.
			continue
		}
		if (!isConfigModule(module.default)) continue
		const source = relative(cwd, filePath).split("\\").join("/")
		registerConfigModule(module.default, source)
		registered.push({ module: module.default as ConfigModule, source })
	}
	return registered
}

/**
 * Load `kwiva.config.ts` from the project root, if it exists.
 *
 * @param cwd - The project root.
 * @returns The entry config or `null`.
 */
export async function loadKwivaConfig(cwd: string): Promise<KwivaConfig | null> {
	const entryPath = join(cwd, "kwiva.config.ts")
	if (!(await Bun.file(entryPath).exists())) return null
	try {
		const module = (await import(pathToFileURL(entryPath).href)) as { default?: unknown }
		return isKwivaConfig(module.default) ? module.default : null
	} catch {
		// Standalone binaries can't import on-disk entry files; fall back to
		// defaults (the config folder scan tries independently).
		return null
	}
}

/**
 * Load the entry config plus the config folder, populating the registry.
 *
 * @param cwd - The project root.
 * @returns The loaded config.
 */
export async function loadConfig(cwd: string): Promise<LoadedConfig> {
	resetConfigRegistry()
	const entry = await loadKwivaConfig(cwd)
	const loadDir = resolve(cwd, entry?.load ?? "./src/config")
	const modules = await loadConfigFolder(loadDir, cwd)
	return { entry, modules, loadDir }
}

/**
 * Load config and validate declared env (fail-fast with the missing-var table).
 *
 * @param cwd - The project root.
 * @returns The loaded config.
 */
export async function bootConfig(cwd: string): Promise<LoadedConfig> {
	const loaded = await loadConfig(cwd)
	assertEnv()
	return loaded
}
