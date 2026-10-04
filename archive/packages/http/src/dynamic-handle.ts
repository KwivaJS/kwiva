// IR → generated REST routes. Bridges the model IR (`@kwiva/data`) into the
// route manifest (`@kwiva/http`). See docs/framework/server/03-api-design.md.
//
// 5 deterministic routes per model unless `routes: false`:
//   GET    /api/{model}        list   (where/page/limit/orderBy/with/q)
//   GET    /api/{model}/:id    get
//   POST   /api/{model}        create
//   PATCH  /api/{model}/:id    update
//   DELETE /api/{model}/:id    delete

import { ModelNotFoundError, allColumns, type Model, type QueryContext, type Row, type WhereOperator } from "@kwiva/data"
import { validateSync } from "@kwiva/schema"
import destr from "destr"

import { error, type ErrorIssue } from "./error.js"
import type { RequestContext } from "./context.js"
import type { QueryRecord } from "./parse-query.js"
import type { RouteDefinition, RouteHandler, RouteManifestEntry } from "./manifest.js"

const SAFE_OPERATORS = new Set(["=", "!=", "<>", ">", ">=", "<", "<=", "like", "not like", "in", "not in", "is", "is not"])

/**
 * Options that control model-route generation.
 *
 * @see generateModelRoutes
 */
export interface ModelRouteOptions {
	/** API prefix; defaults to `/api`. */
	prefix?: string
	/** Restrict generation to these model names. */
	include?: string[]
	/** Skip these model names. */
	exclude?: string[]
}

/**
 * Generate the five deterministic REST routes for every registered model.
 *
 * Each model produces exactly these routes unless `routes: false` is set on
 * the model (predictable for docs/tooling):
 *
 * ```
 * GET    /api/{model}      list        (where/page/limit/orderBy/with/q)
 * GET    /api/{model}/:id  get
 * POST   /api/{model}      create
 * PATCH  /api/{model}/:id  update
 * DELETE /api/{model}/:id  delete
 * ```
 *
 * Route handlers validate fields and operators against the model IR, so
 * unknown fields / unsafe operators produce `VALIDATION` (422) responses
 * instead of malformed SQL. `belongsTo` relations are writable via the
 * `<relation>Id` column. List queries support `where`, `orderBy`, and `with`
 * as JSON/CSV query parameters.
 *
 * @param models - The registered models (either a `Map` or any iterable of
 * `Model`s).
 * @param options - Prefix, include, and exclude filters.
 * @returns The generated `RouteDefinition`s, mountable via `compose`.
 *
 * @example
 * ```ts
 * const handler = compose({
 *   routes: generateModelRoutes(models(), { prefix: '/api' }),
 * })
 * ```
 *
 * @see models
 * @see compose
 * @see ModelRouteOptions
 */
export function generateModelRoutes(
	models: Iterable<Model> | ReadonlyMap<string, Model>,
	options: ModelRouteOptions = {},
): RouteDefinition[] {
	const prefix = options.prefix ?? "/api"
	const list = models instanceof Map ? [...models.values()] : [...(models as Iterable<Model>)]
	const definitions: RouteDefinition[] = []
	for (const model of list) {
		if (model.ir.options.routes === false) continue
		if (options.include !== undefined && !options.include.includes(model.name)) continue
		if (options.exclude !== undefined && options.exclude.includes(model.name)) continue
		definitions.push(...routesForModel(model, prefix))
	}
	return definitions
}

function permissionFor(model: Model, action: string): string | false {
	const permission = model.ir.options.permission
	if (permission === false) return false
	return `${permission ?? model.name}.${action}`
}

function entry(
	model: Model,
	method: RouteManifestEntry["method"],
	path: string,
	action: string,
): RouteManifestEntry {
	const result: RouteManifestEntry = {
		method,
		path,
		tags: [model.name],
		model: model.name,
		action,
		permission: permissionFor(model, action),
		schemas: {},
	}
	// Inline model rate-limit (ADR-0020) overrides the api defaults per route.
	// `cache` is a query cache (see ModelCacheRule), not a route response rule,
	// so it is consumed by the data layer rather than the route manifest.
	if (model.ir.options.rateLimit !== undefined) result.rateLimit = model.ir.options.rateLimit
	return result
}

function contextOf(tenantId?: string): QueryContext {
	return tenantId === undefined ? {} : { tenantId }
}

function parseListQuery(
	model: Model,
	query: QueryRecord,
): { where: Array<[string, string, unknown]>; orderBy: Record<string, "asc" | "desc">; withRelations: string[]; page: number; limit: number; issues: ErrorIssue[] } {
	const issues: ErrorIssue[] = []
	const fieldNames = new Set(allColumns(model.ir).map((field) => field.name))
	const relationNames = new Set(model.ir.relations.map((relation) => relation.name))
	const where: Array<[string, string, unknown]> = []
	const orderBy: Record<string, "asc" | "desc"> = {}
	const withRelations: string[] = []

	const rawWhere = firstValue(query, "where")
	if (rawWhere !== undefined) {
		const parsed = parseJson(rawWhere)
		if (parsed === undefined || typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			issues.push({ path: ["where"], message: "must be a JSON object" })
		} else {
			for (const [field, value] of Object.entries(parsed as Record<string, unknown>)) {
				if (!fieldNames.has(field)) {
					issues.push({ path: ["where", field], message: `unknown field "${field}"` })
					continue
				}
				if (typeof value === "object" && value !== null && !Array.isArray(value)) {
					for (const [operator, operand] of Object.entries(value as Record<string, unknown>)) {
						if (!SAFE_OPERATORS.has(operator)) {
							issues.push({ path: ["where", field, operator], message: `unsupported operator "${operator}"` })
							continue
						}
						where.push([field, operator, operand])
					}
				} else {
					where.push([field, "=", value])
				}
			}
		}
	}

	const rawOrder = firstValue(query, "orderBy")
	if (rawOrder !== undefined) {
		const parsed = parseJson(rawOrder)
		if (parsed === undefined || typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			issues.push({ path: ["orderBy"], message: "must be a JSON object" })
		} else {
			for (const [field, dir] of Object.entries(parsed as Record<string, unknown>)) {
				if (!fieldNames.has(field)) {
					issues.push({ path: ["orderBy", field], message: `unknown field "${field}"` })
					continue
				}
				orderBy[field] = dir === "desc" ? "desc" : "asc"
			}
		}
	}

	const rawWith = firstValue(query, "with")
	if (rawWith !== undefined) {
		for (const relation of rawWith.split(",").map((value) => value.trim()).filter(Boolean)) {
			if (!relationNames.has(relation)) {
				issues.push({ path: ["with", relation], message: `unknown relation "${relation}"` })
				continue
			}
			withRelations.push(relation)
		}
	}

	const page = Math.max(1, Number(firstValue(query, "page") ?? 1) || 1)
	const limit = Math.min(200, Math.max(1, Number(firstValue(query, "limit") ?? 20) || 20))
	return { where, orderBy, withRelations, page, limit, issues }
}

function firstValue(query: QueryRecord, key: string): string | undefined {
	const value = query[key]
	if (value === undefined) return undefined
	return Array.isArray(value) ? value[0] : value
}

function parseJson(value: string): unknown {
	return destr(value)
}

function validateBody(model: Model, body: unknown, partial: boolean): ErrorIssue[] {
	const issues: ErrorIssue[] = []
	if (typeof body !== "object" || body === null || Array.isArray(body)) {
		return [{ path: ["body"], message: "must be a JSON object" }]
	}
	const columns = new Map(allColumns(model.ir).map((field) => [field.name, field]))
	const record = body as Row
	for (const key of Object.keys(record)) {
		// belongsTo relations may be supplied via `<relation>Id` (already a column).
		if (!columns.has(key)) issues.push({ path: [key], message: `unknown field "${key}"` })
	}
	for (const field of model.ir.fields) {
		const value = record[field.name]
		if (value === undefined) {
			if (!partial && !field.optional && !field.hasDefault && !field.primaryKey) {
				issues.push({ path: [field.name], message: "is required" })
			}
			continue
		}
		const schema = model.compiled.validators[field.name]
		if (schema !== undefined) {
			const result = validateSync(schema, value)
			if (!result.success) {
				for (const issue of result.issues) {
					issues.push({ path: [field.name, ...issue.path], message: issue.message })
				}
			}
		}
	}
	return issues
}

function tenantContext(ctx: RequestContext): QueryContext {
	// Tenant + session resolved by the app kernel (tenancy/authorization) flow
	// into the data layer's automatic scoping (ADR-0015).
	const carrier = ctx as unknown as {
		tenantId?: string
		tenant?: { id?: string }
		session?: { userId?: string }
	}
	const tenantId = carrier.tenantId ?? carrier.tenant?.id
	const out: QueryContext = {}
	if (tenantId !== undefined) out.tenantId = tenantId
	if (carrier.session !== undefined) out.session = carrier.session
	return out
}

function routesForModel(model: Model, prefix: string): RouteDefinition[] {
	const base = `${prefix}/${model.name}`

	const list: RouteHandler = async (ctx) => {
		const parsed = parseListQuery(model, ctx.query)
		if (parsed.issues.length > 0) return error("VALIDATION", { issues: parsed.issues, requestId: ctx.requestId })
		let builder = model.query(tenantContext(ctx))
		for (const [field, operator, value] of parsed.where) builder = builder.where(field, operator as WhereOperator, value)
		if (Object.keys(parsed.orderBy).length > 0) builder = builder.orderBy(parsed.orderBy)
		if (parsed.withRelations.length > 0) builder = builder.with(...parsed.withRelations)
		return builder.page(parsed.page, parsed.limit)
	}

	const get: RouteHandler = async (ctx) => {
		try {
			return await model.findOrFail(ctx.params.id, tenantContext(ctx))
		} catch (thrown) {
			if (thrown instanceof ModelNotFoundError) return error("NOT_FOUND", { message: thrown.message, requestId: ctx.requestId })
			throw thrown
		}
	}

	const create: RouteHandler = async (ctx) => {
		const issues = validateBody(model, ctx.body, false)
		if (issues.length > 0) return error("VALIDATION", { issues, requestId: ctx.requestId })
		ctx.set.status = 201
		return model.create(ctx.body as Row, tenantContext(ctx))
	}

	const update: RouteHandler = async (ctx) => {
		const issues = validateBody(model, ctx.body, true)
		if (issues.length > 0) return error("VALIDATION", { issues, requestId: ctx.requestId })
		try {
			return await model.update(ctx.params.id, ctx.body as Row, tenantContext(ctx))
		} catch (thrown) {
			if (thrown instanceof ModelNotFoundError) return error("NOT_FOUND", { message: thrown.message, requestId: ctx.requestId })
			throw thrown
		}
	}

	const remove: RouteHandler = async (ctx) => {
		try {
			await model.delete(ctx.params.id, tenantContext(ctx))
		} catch (thrown) {
			if (thrown instanceof ModelNotFoundError) return error("NOT_FOUND", { message: thrown.message, requestId: ctx.requestId })
			throw thrown
		}
		ctx.set.status = 204
		return null
	}

	return [
		{ entry: entry(model, "GET", base, "list"), handler: list },
		{ entry: entry(model, "GET", `${base}/:id`, "get"), handler: get },
		{ entry: entry(model, "POST", base, "create"), handler: create },
		{ entry: entry(model, "PATCH", `${base}/:id`, "update"), handler: update },
		{ entry: entry(model, "DELETE", `${base}/:id`, "delete"), handler: remove },
	]
}
