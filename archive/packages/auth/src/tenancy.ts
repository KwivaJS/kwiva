// Tenancy — the organization plugin is the engine (org = tenant), and the
// resolution strategy is fully configurable (`src/config/tenancy.ts` +
// `defineTenancy` inline overrides, ADR-0020). Resolution attaches
// `ctx.tenant` / `ctx.tenantId`, which the data layer uses for automatic
// scoping (ADR-0015).

import { config } from "@kwiva/config"
import type { Resolver, RequestContext } from "@kwiva/http"

import type { KwivaAuth } from "./index.js"

/** The default tenancy mode (organization-based). */
export const DEFAULT_TENANCY_MODE = "org"

/**
 * How a request maps to a tenant.
 *
 * - `org` — the session's active organization (Better Auth organization plugin)
 * - `fixed` — a single configured tenant
 * - `header` — a request header (`x-tenant-id` by default)
 * - `path` — the first path segment
 * - `domain` — the subdomain of the `Host`
 * - `none` — disabled
 */
export type TenancyMode = "org" | "fixed" | "header" | "path" | "domain" | "none"

/** A resolved tenant. */
export interface TenantInfo {
	/** Tenant/org id. */
	id: string
	/** Display name. */
	name?: string
	/** Slug. */
	slug?: string
	/** Any additional tenant fields. */
	[key: string]: unknown
}

/**
 * Tenancy configuration. Inline values win over `src/config/tenancy.ts`.
 *
 * @see defineTenancy
 */
export interface TenancyOptions {
	/** Resolution strategy (default `org`). */
	mode?: TenancyMode
	/** The model column used for automatic scoping (`tenantId`). */
	tenantField?: string
	/** Models opted into scoping (`*` or a list). */
	models?: string[] | "*"
	/** Header name for `header` mode. */
	headerName?: string
	/** The tenant for `fixed` mode. */
	fixed?: TenantInfo
	/** Resolve a tenant key (`header`/`path`/`domain` modes). */
	lookup?: (key: string) => Promise<TenantInfo | null> | TenantInfo | null
}

/**
 * Declare tenancy config (identity at runtime; typing + inline override).
 *
 * @param options - Tenancy options.
 * @returns The same options.
 */
export function defineTenancy(options: TenancyOptions = {}): TenancyOptions {
	return options
}

/**
 * Build a per-request tenant resolver.
 *
 * @param auth - The compiled auth contribution (used by `org` mode).
 * @param tenancy - Tenancy options (inline wins over `src/config/tenancy.ts`).
 * @returns A `Resolver` attaching `ctx.tenant` + `ctx.tenantId`.
 */
export function tenantResolver(auth: KwivaAuth, tenancy: TenancyOptions = {}): Resolver {
	return async (ctx: RequestContext): Promise<Record<string, unknown>> => {
		const mode =
			tenancy.mode ?? config<TenancyMode>("tenancy.mode") ?? DEFAULT_TENANCY_MODE
		if (mode === "none") return {}

		let tenant: TenantInfo | null = null
		if (mode === "org") {
			tenant = await auth.getTenant(ctx.request)
		} else if (mode === "fixed") {
			tenant = tenancy.fixed ?? config<TenantInfo>("tenancy.fixed") ?? null
		} else {
			const headerName = tenancy.headerName ?? config<string>("tenancy.headerName") ?? "x-tenant-id"
			let key: string | undefined
			if (mode === "header") key = ctx.headers[headerName.toLowerCase()]
			else if (mode === "path") key = ctx.path.split("/").filter((part) => part.length > 0)[0]
			else if (mode === "domain") key = (ctx.headers["host"] ?? "").split(".")[0]
			if (key !== undefined && key !== "") {
				tenant = tenancy.lookup !== undefined ? await tenancy.lookup(key) : { id: key }
			}
		}

		if (tenant === null) return {}
		return { tenant, tenantId: tenant.id }
	}
}
