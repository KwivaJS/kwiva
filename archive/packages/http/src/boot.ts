// The 8-step boot sequence from platform/07-application-composition.md:
//   1 config load + env validation   2 module contributions (stub until B034)
//   3 model scan → IR                 4 route registration
//   5 middleware assembly             6 providers boot
//   7 engine init (stub)              8 listen
// Shutdown inverts: providers stop → handler stop.

import { logger } from "@kwiva/core"
import { bootConfig, config, type LoadedConfig } from "@kwiva/config"
import { db, migrationsFolder, scanModels, syncModels, type Model } from "@kwiva/data"
import { existsSync } from "node:fs"

import { compose, type ComposedApp } from "./compose.js"
import { generateModelRoutes } from "./dynamic-handle.js"
import type { KwivaApp } from "./define-app.js"
import { isWebSocketUpgrade } from "./universal/index.js"
import { createBunWebSocketAdapter, type BunWebSocketAdapter } from "./ws-bun.js"

/**
 * Options for `KwivaApp.boot()`.
 *
 * @see KwivaApp
 */
export interface BootOptions {
	/** Working directory (defaults to `process.cwd()`). */
	cwd?: string
	/** Port override (defaults to `PORT`/config/3000). */
	port?: number
	/** API route prefix (defaults to config `api.prefix`/`/api`). */
	apiPrefix?: string
	/** Start a Bun server (default `true`; tests pass `false`). */
	listen?: boolean
	/** Explicit models, overriding the app definition and disk scan. */
	models?: Model[]
	/**
	 * An asset interceptor tried before the app handler (e.g. dev client
	 * bundles). Return `undefined` to fall through to the app.
	 */
	assets?: (request: Request) => Response | undefined | Promise<Response | undefined>
}

/**
 * A booted application.
 *
 * @see KwivaApp.boot
 */
export interface BootedApp {
	/** The kernel that was booted. */
	app: KwivaApp
	/** The composed HTTP handler. */
	handler: ComposedApp
	/** The discovered/declared models. */
	models: Model[]
	/** The loaded config (entry + modules). */
	config: LoadedConfig
	/** The API prefix in use. */
	apiPrefix: string
	/** The listening URL (when `listen`). */
	url?: string
	/** The listening port (when `listen`). */
	port?: number
	/** Shut down providers + engine. */
	stop(): Promise<void>
}

/**
 * Boot a Kwiva application through the documented 8-step sequence.
 *
 * @param app - The kernel to boot.
 * @param options - Boot overrides (cwd, port, listen).
 * @returns The booted application handle.
 *
 * @see DefineAppOptions
 */
export async function boot(app: KwivaApp, options: BootOptions = {}): Promise<BootedApp> {
	const cwd = options.cwd ?? process.cwd()

	// 1. config folder load + env validation (fail-fast).
	const loaded = await bootConfig(cwd)

	// 2. module contributions merge (stub until B034).
	const modules = app.options.modules ?? []
	if (modules.length > 0) logger.debug({ modules: modules.length }, "module contributions (stub)")

	// 3. model scan → IR.
	const declaredModels = options.models ?? app.options.models
	let resolvedModels: Model[]
	if (declaredModels !== undefined) {
		resolvedModels = declaredModels
		db.sync(resolvedModels)
	} else {
		resolvedModels = await scanModels({ cwd })
		syncModels()
	}
	const modelList = resolvedModels

	// 3b. migration-drift dev warning (real drift detection lands in B020).
	if (modelList.length > 0 && !existsSync(migrationsFolder(cwd))) {
		logger.warn(
			{ folder: migrationsFolder(cwd) },
			"no migrations folder found — run `kwiva db:generate` to snapshot the schema",
		)
	}

	// 4. route registration: generated model routes + controllers.
	const apiPrefix = options.apiPrefix ?? (config<string>("api.prefix") || "/api")
	const generated = generateModelRoutes(modelList, { prefix: apiPrefix })

	// Auto session resolution: if an auth contribution exposes `getSession`,
	// attach `ctx.session` every request (app resolvers still run too).
	const resolveList = [
		...(app.options.resolve === undefined
			? []
			: Array.isArray(app.options.resolve)
				? app.options.resolve
				: [app.options.resolve]),
	]
	const auth = app.options.auth
	if (auth?.getSession !== undefined) {
		const getSession = auth.getSession.bind(auth)
		resolveList.push(async (ctx) => ({ session: await getSession(ctx.request) }))
	}

	const handler = compose({
		...app.options,
		apiPrefix,
		resolve: resolveList,
		routes: [...generated, ...(app.options.routes ?? [])],
	})

	// 5. middleware stack assembly — app options order (config wiring in B023).
	const middlewareCount = app.options.middleware?.length ?? 0
	if (middlewareCount > 0) logger.debug({ middleware: middlewareCount }, "middleware stack assembled")

	// 6. providers boot.
	for (const provider of app.options.providers ?? []) {
		if (provider.boot) await provider.boot()
	}

	// 7. engine init (storage/cache/scheduler/ws — stubs until later batches).

	// 8. listen.
	const envPortRaw = process.env.PORT
	const envPort = envPortRaw !== undefined && envPortRaw !== "" ? Number(envPortRaw) : undefined
	const port = options.port ?? envPort ?? config<number>("server.port") ?? 3000
	const host = process.env.HOST ?? config<string>("server.host") ?? "localhost"
	const shouldListen = options.listen ?? true

	let server: { port?: number; stop(closeActiveConnections?: boolean): void } | undefined
	let actualPort: number | undefined
	let stopWebSockets: BunWebSocketAdapter | undefined
	const assets = options.assets
	async function serveRequest(request: Request): Promise<Response> {
		if (assets !== undefined) {
			const asset = await assets(request)
			if (asset !== undefined) return asset
		}
		return handler(request)
	}
	if (shouldListen) {
		// 7b. WebSocket engine (crossws) — only when the app declares ws routes.
		const wsAdapter = handler.webSockets.length > 0 ? createBunWebSocketAdapter(handler.webSockets) : undefined
		if (wsAdapter !== undefined) {
			const authWs = wsAdapter
			server = Bun.serve({
				port,
				hostname: host,
				development: true,
				websocket: authWs.websocket,
				fetch: (request, bunServer) => {
					if (isWebSocketUpgrade(request) && handler.webSockets.some((route) => route.path === new URL(request.url).pathname)) {
						return authWs.handleUpgrade(request, bunServer).then((response) => response ?? serveRequest(request))
					}
					return serveRequest(request)
				},
			})
			stopWebSockets = wsAdapter
		} else {
			server = Bun.serve({ port, hostname: host, development: true, fetch: serveRequest })
		}
		actualPort = server.port ?? port
	}

	logger.info(
		{ port: actualPort, models: modelList.map((model) => model.name), apiPrefix },
		"kwiva app booted",
	)

	return {
		app,
		handler,
		models: modelList,
		config: loaded,
		apiPrefix,
		url: actualPort !== undefined ? `http://${host === "0.0.0.0" ? "localhost" : host}:${actualPort}` : undefined,
		port: actualPort,
		async stop() {
			for (const provider of app.options.providers ?? []) {
				if (provider.stop) await provider.stop()
			}
			if (stopWebSockets !== undefined) await stopWebSockets.close()
			if (server) server.stop(true)
			await handler.stop()
		},
	}
}
