/**
 * @module auth
 *
 * `@kwiva/auth` — `defineAuth`, the auth surface. Better Auth is a sealed
 * engine (ADR-0009, ADR-0016): app code imports only this package.
 *
 * Configuration is resolved lazily (folder `src/config/auth.ts` defaults →
 * inline `defineAuth` options; inline wins, ADR-0020) so plugins declared in
 * config are honored. The engine mounts as a web-standard handler and powers
 * session + tenant (organization) resolution.
 */

import { betterAuth } from "better-auth"
import { memoryAdapter } from "better-auth/adapters/memory"

import { config } from "@kwiva/config"
import { error, type BeforeHook, type RequestContext, type Resolver } from "@kwiva/http"

import { resolvePlugins } from "./plugins.js"

export { AUTH_PLUGINS, resolvePlugins, type AuthPluginFactory } from "./plugins.js"
export {
	defineTenancy,
	tenantResolver,
	DEFAULT_TENANCY_MODE,
	type TenantInfo,
	type TenancyOptions,
	type TenancyMode,
} from "./tenancy.js"

import type { TenantInfo } from "./tenancy.js"

/** The default mount path for the auth handler. */
export const DEFAULT_AUTH_BASE_PATH = "/api/auth"

/**
 * Options for `defineAuth`. Inline values win over `src/config/auth.ts`
 * defaults (ADR-0020).
 *
 * @see defineAuth
 */
export interface DefineAuthOptions {
	/** Signing/session secret (defaults to config, then `BETTER_AUTH_SECRET`/`AUTH_SECRET`). */
	secret?: string
	/** Public base URL (cookies/OAuth callbacks). */
	baseURL?: string
	/** Mount path prefix (default `/api/auth`). */
	basePath?: string
	/** A Better Auth database adapter (drizzle over `@kwiva/data`); defaults to an in-memory adapter for dev/tests. */
	database?: unknown
	/** Email/password configuration. */
	emailAndPassword?: { enabled?: boolean; minPasswordLength?: number; [key: string]: unknown }
	/** Session configuration. */
	session?: Record<string, unknown>
	/** User model/field mapping. */
	user?: Record<string, unknown>
	/** Social/OAuth providers. */
	socialProviders?: Record<string, unknown>
	/** Trusted origins. */
	trustedOrigins?: string[]
	/**
	 * Enable the organization plugin (organizations = tenants, ADR-0015). Pass
	 * an object to configure it (roles, `allowUserToCreateOrganization`, …).
	 */
	organizations?: boolean | Record<string, unknown>
	/** Pre-built Better Auth plugin instances (advanced). */
	plugins?: unknown[]
	/**
	 * Declarative plugin configuration (`{ organization: {...}, admin: {} }`).
	 * Merged over `src/config/auth.ts > plugins` (inline wins).
	 */
	pluginConfig?: Record<string, unknown>
	/** Any additional Better Auth option. */
	[key: string]: unknown
}

/**
 * A compiled auth contribution.
 *
 * Satisfies the HTTP kernel's `auth` slot (handler + basePath) and adds session
 * helpers for server-side use.
 *
 * @see defineAuth
 */
export interface KwivaAuth {
	/** The web-standard auth handler to mount at `basePath`. */
	handler(request: Request): Promise<Response>
	/** The underlying Better Auth instance (server API: `api.*`, `$Infer`, …). */
	readonly instance: unknown
	/** The Better Auth server API client (`auth.api.*`). */
	readonly api: unknown
	/** The mount path prefix. */
	readonly basePath: string
	/** Resolve the current session from a request (or `null`). */
	getSession(request: Request): Promise<{ user: unknown; session: unknown } | null>
	/** Resolve the active organization (tenant) from a request (or `null`). */
	getTenant(request: Request): Promise<TenantInfo | null>
}

interface BetterAuthInstance {
	handler: (request: Request) => Promise<Response>
	api: {
		getSession(input: { headers: Headers }): Promise<unknown>
		getFullOrganization?(input: { headers: Headers }): Promise<unknown>
	}
}

/** Seed the core Better Auth tables for the in-memory adapter. */
function emptyMemoryDb(organizations: boolean): Record<string, unknown[]> {
	const db: Record<string, unknown[]> = { user: [], session: [], account: [], verification: [] }
	if (organizations) {
		Object.assign(db, { organization: [], member: [], invitation: [], team: [], teamMember: [] })
	}
	return db
}

/**
 * Define the application's auth surface (configuration resolved lazily).
 *
 * ```ts
 * // src/app/http/auth.ts
 * import { defineAuth } from '@kwiva/auth'
 * export default defineAuth({ organizations: true })
 * ```
 *
 * @param options - Auth configuration (inline wins over `src/config/auth.ts`).
 * @returns A `KwivaAuth` contribution.
 */
export function defineAuth(options: DefineAuthOptions = {}): KwivaAuth {
	let built: BetterAuthInstance | undefined

	const instance = (): BetterAuthInstance => {
		if (built !== undefined) return built

		const basePath = options.basePath ?? config<string>("auth.basePath") ?? DEFAULT_AUTH_BASE_PATH
		const secret =
			options.secret ?? config<string>("auth.secret") ?? process.env.BETTER_AUTH_SECRET ?? process.env.AUTH_SECRET

		const folderPlugins = config<Record<string, unknown>>("auth.plugins")
		const pluginConfig: Record<string, unknown> = { ...(folderPlugins ?? {}), ...(options.pluginConfig ?? {}) }
		const organizations = options.organizations ?? config<boolean | Record<string, unknown>>("auth.organizations")
		if (organizations !== undefined && organizations !== false && pluginConfig.organization === undefined) {
			pluginConfig.organization = typeof organizations === "object" ? organizations : {}
		}
		const plugins = [...(options.plugins ?? []), ...resolvePlugins(pluginConfig)]

		const cfg: Record<string, unknown> = {
			basePath,
			emailAndPassword: {
				enabled: true,
				...(config<Record<string, unknown>>("auth.emailAndPassword") ?? {}),
				...(options.emailAndPassword ?? {}),
			},
			database: options.database ?? memoryAdapter(emptyMemoryDb("organization" in pluginConfig)),
		}
		if (secret !== undefined) cfg.secret = secret
		const baseURL = options.baseURL ?? config<string>("auth.baseURL") ?? process.env.BETTER_AUTH_URL
			?? `http://localhost:${process.env.PORT ?? 3000}`
		if (baseURL !== undefined) cfg.baseURL = baseURL
		const session = options.session ?? config<Record<string, unknown>>("auth.session")
		if (session !== undefined) cfg.session = session
		const user = options.user ?? config<Record<string, unknown>>("auth.user")
		if (user !== undefined) cfg.user = user
		const socialProviders = options.socialProviders ?? config<Record<string, unknown>>("auth.socialProviders")
		if (socialProviders !== undefined) cfg.socialProviders = socialProviders
		const trustedOrigins = options.trustedOrigins ?? config<string[]>("auth.trustedOrigins")
		if (trustedOrigins !== undefined) cfg.trustedOrigins = trustedOrigins
		if (plugins.length > 0) cfg.plugins = plugins

		built = betterAuth(cfg as never) as BetterAuthInstance
		return built
	}

	return {
		basePath: options.basePath ?? DEFAULT_AUTH_BASE_PATH,
		get instance() {
			return instance()
		},
		get api() {
			return instance().api
		},
		handler: (request) => instance().handler(request),
		async getSession(request: Request) {
			const result = (await instance().api.getSession({ headers: request.headers })) as {
				user?: unknown
				session?: unknown
			} | null
			if (result === null || result === undefined) return null
			return { user: result.user, session: result.session }
		},
		async getTenant(request: Request): Promise<TenantInfo | null> {
			const auth = instance()
			const session = (await auth.api.getSession({ headers: request.headers })) as {
				session?: { activeOrganizationId?: string | null }
			} | null
			const orgId = session?.session?.activeOrganizationId
			if (orgId === undefined || orgId === null || orgId === "") return null
			if (auth.api.getFullOrganization === undefined) return { id: orgId }
			try {
				const org = (await auth.api.getFullOrganization({ headers: request.headers })) as {
					id?: string
					name?: string
					slug?: string
				} | null
				if (org !== null && org !== undefined) {
					return {
						id: org.id ?? orgId,
						...(org.name !== undefined ? { name: org.name } : {}),
						...(org.slug !== undefined ? { slug: org.slug } : {}),
					}
				}
			} catch {
				// No membership for the active org — fall back to the id.
			}
			return { id: orgId }
		},
	}
}

/**
 * A per-request resolver that attaches `ctx.session` from the auth engine.
 *
 * @param auth - The compiled auth contribution.
 * @returns A `Resolver` for `defineApp({ resolve })`.
 */
export function sessionResolver(auth: KwivaAuth): Resolver {
	return async (ctx: RequestContext) => ({ session: await auth.getSession(ctx.request) })
}

/**
 * A guard that requires an authenticated session (401 otherwise). Resolves the
 * session and attaches it to the context.
 *
 * @param auth - The compiled auth contribution.
 * @returns A before-handle hook.
 */
export function requireAuth(auth: KwivaAuth): BeforeHook {
	return async (ctx: RequestContext) => {
		const session = await auth.getSession(ctx.request)
		if (session === null || session.user == null) {
			return error("UNAUTHORIZED", { requestId: ctx.requestId })
		}
		;(ctx as unknown as Record<string, unknown>).session = session
		return undefined
	}
}
