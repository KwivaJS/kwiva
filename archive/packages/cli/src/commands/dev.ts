// `kwiva dev` v0 — boots the composed pipeline on Bun.serve. No oxc
// transform/bundling yet (B013/B014); Bun executes TS natively.
// See docs/framework/foundation/05-server-foundation.md.

import { pathToFileURL } from "node:url"
import { join } from "node:path"

import { logger } from "@kwiva/core"
import { models, scanModels, syncModels, type Model } from "@kwiva/data"
import { compose, generateModelRoutes } from "@kwiva/http"

import { register } from "../router.js"
import { createClientAssetHandler } from "../client.js"

/**
 * Configuration loaded from `kwiva.config.ts`.
 *
 * @see bootstrapApp
 */
export interface DevConfig {
	/** The port the dev server listens on. */
	port?: number
	/** The API route prefix (default `/api`). */
	apiPrefix?: string
}

/**
 * The running dev server handle returned by `bootstrapApp`.
 *
 * Used by both `kwiva dev` and integration tests (which call `stop()` to
 * clean up the Bun.serve binding).
 *
 * @see bootstrapApp
 */
export interface RunningApp {
	/** The actual port the server is listening on. */
	port: number
	/** The base URL (e.g. `http://localhost:3000`). */
	url: string
	/** The composed request handler (useful for tests). */
	handler: (request: Request) => Promise<Response>
	/** The discovered models (for test assertions). */
	models: Model[]
	/** Shut down the dev server. */
	stop(): void
}

async function loadConfig(cwd: string): Promise<DevConfig> {
	const configPath = join(cwd, "kwiva.config.ts")
	if (!(await Bun.file(configPath).exists())) return {}
	// Config loading is a stub until B012 (`@kwiva/config`).
	const module = (await import(pathToFileURL(configPath).href)) as { default?: unknown }
	const config = (module.default ?? {}) as {
		port?: number
		server?: { port?: number }
		api?: { prefix?: string }
	}
	const result: DevConfig = {}
	const port = config.server?.port ?? config.port
	if (port !== undefined) result.port = port
	if (config.api?.prefix !== undefined) result.apiPrefix = config.api.prefix
	return result
}

/**
 * Options for `bootstrapApp`.
 *
 * @see bootstrapApp
 * @see RunningApp
 */
export interface BootstrapOptions {
	/** Working directory (defaults to `process.cwd()`). */
	cwd?: string
	/** Port override (defaults to env/`.config`/3000). */
	port?: number
	/** API route prefix (default `/api`). */
	apiPrefix?: string
}

/** The subset of a `defineApp` kernel the dev server drives. */
interface BootstrapKernel {
	boot(options: {
		cwd: string
		port?: number
		apiPrefix?: string
		listen?: boolean
		assets?: (request: Request) => Response | undefined | Promise<Response | undefined>
	}): Promise<{
		handler: (request: Request) => Promise<Response>
		models: Model[]
		port?: number
		url?: string
		stop(): Promise<void>
	}>
}

async function loadBootstrapApp(cwd: string): Promise<BootstrapKernel | undefined> {
	const path = join(cwd, "src", "bootstrap", "app.ts")
	if (!(await Bun.file(path).exists())) return undefined
	try {
		const module = (await import(pathToFileURL(path).href)) as { app?: unknown }
		const kernel = module.app as BootstrapKernel | undefined
		return kernel !== undefined && typeof kernel.boot === "function" ? kernel : undefined
	} catch {
		return undefined
	}
}

/**
 * Boot the app in-process and return a running server.
 *
 * When `src/bootstrap/app.ts` exports a `defineApp` kernel, the full boot
 * sequence (config → models → routes → providers → listen) is used; otherwise
 * it falls back to scanning models + composing generated CRUD routes.
 *
 * @param options - cwd, port, and apiPrefix overrides.
 * @returns The running server handle.
 *
 * @see RunningApp
 * @see bootstrapApp
 */
export async function bootstrapApp(options: BootstrapOptions = {}): Promise<RunningApp> {
	const cwd = options.cwd ?? process.cwd()
	const config = await loadConfig(cwd)

	// Prefer the app kernel when present.
	const kernel = await loadBootstrapApp(cwd)
	if (kernel !== undefined) {
		const booted = await kernel.boot({
			cwd,
			...(options.port !== undefined ? { port: options.port } : {}),
			...(options.apiPrefix !== undefined ? { apiPrefix: options.apiPrefix } : {}),
			listen: true,
			assets: createClientAssetHandler(cwd),
		})
		const actualPort = booted.port ?? options.port ?? config.port ?? 3000
		logger.info({ port: actualPort, models: booted.models.map((model) => model.name) }, "kwiva dev listening")
		return {
			port: actualPort,
			url: booted.url ?? `http://localhost:${actualPort}`,
			handler: booted.handler,
			models: booted.models,
			stop: () => {
				void booted.stop()
			},
		}
	}

	const scanned = await scanModels({ cwd })
	syncModels()

	const apiPrefix = options.apiPrefix ?? config.apiPrefix ?? "/api"
	const handler = compose({ routes: generateModelRoutes(models(), { prefix: apiPrefix }) })

	const envPortRaw = process.env.PORT
	const envPort = envPortRaw !== undefined && envPortRaw !== "" ? Number(envPortRaw) : undefined
	const port = options.port ?? envPort ?? config.port ?? 3000
	const server = Bun.serve({ port, development: true, fetch: handler })
	const actualPort = server.port ?? port

	logger.info(
		{ port: actualPort, models: scanned.map((model) => model.name), apiPrefix },
		"kwiva dev listening",
	)

	return {
		port: actualPort,
		url: `http://localhost:${actualPort}`,
		handler,
		models: scanned,
		stop: () => {
			server.stop(true)
		},
	}
}

register("dev", {
	description: "start the dev server (Bun.serve)",
	async handler() {
		const app = await bootstrapApp()
		return 0
	},
})
