// OpenAPI 3.1 document generation from the route manifest + model IR.
// See docs/framework/foundation/04-framework-http.md.
//
// The route manifest is the single source: paths/operations come from
// `RouteManifestEntry`, and reusable schemas come from the model IR. A route
// may override any operation field via its `openAPI` option (the escape hatch).

import type { FieldIR, ModelIR } from "@kwiva/schema"

import type { RouteManifestEntry } from "./manifest.js"

/** The API metadata block (OpenAPI `info`). */
export interface OpenApiInfo {
	title: string
	version: string
	description?: string
}

/** Options for `buildOpenApiDocument`. */
export interface OpenApiOptions {
	/** The routes to document. */
	routes: RouteManifestEntry[]
	/** Models to expose under `components.schemas`. */
	models?: ModelIR[]
	/** API metadata. Defaults to a generic title/version. */
	info?: Partial<OpenApiInfo>
	/** Server URLs. */
	servers?: Array<{ url: string; description?: string }>
	/** Path for the generated spec (informational; used by the compose mount). */
	path?: string
}

/** A JSON Schema fragment (structurally OpenAPI 3.1 compatible). */
export interface JsonSchema {
	[key: string]: unknown
}

/**
 * Convert a model field IR to a JSON Schema fragment.
 *
 * @param field - The field IR.
 * @returns A JSON Schema fragment.
 */
export function fieldToJsonSchema(field: FieldIR): JsonSchema {
	const schema: JsonSchema = {}
	switch (field.kind) {
		case "integer":
			schema.type = "integer"
			break
		case "float":
			schema.type = "number"
			break
		case "boolean":
			schema.type = "boolean"
			break
		case "timestamp":
			schema.type = "string"
			schema.format = "date-time"
			break
		case "date":
			schema.type = "string"
			schema.format = "date"
			break
		case "uuid":
			schema.type = "string"
			schema.format = "uuid"
			break
		case "ulid":
			schema.type = "string"
			schema.pattern = "^[0-9A-HJKMNP-TV-Z]{26}$"
			break
		case "json":
			break
		case "bytes":
			schema.type = "string"
			schema.format = "binary"
			break
		case "enum":
			schema.type = "string"
			if (field.enumValues !== undefined) schema.enum = field.enumValues
			break
		default:
			schema.type = "string"
	}
	if (field.hasDefault) schema.default = field.default
	if (field.description !== undefined) schema.description = field.description
	return schema
}

/**
 * Convert a model IR into an OpenAPI component schema.
 *
 * @param ir - The model IR.
 * @returns A JSON Schema object with `properties` + `required`.
 */
export function modelToJsonSchema(ir: ModelIR): JsonSchema {
	const properties: Record<string, JsonSchema> = {}
	const required: string[] = []
	for (const field of ir.fields) {
		properties[field.name] = fieldToJsonSchema(field)
		if (!field.optional && !field.hasDefault) required.push(field.name)
	}
	const schema: JsonSchema = { type: "object", properties }
	if (required.length > 0) schema.required = required
	return schema
}

/** Convert an Express/rou3-style `:param` path to an OpenAPI `{param}` path. */
export function toOpenApiPath(path: string): string {
	return path.replace(/:([A-Za-z0-9_]+)/g, "{$1}")
}

/** Extract `:param` names from a route path. */
export function pathParams(path: string): string[] {
	const names: string[] = []
	for (const match of path.matchAll(/:([A-Za-z0-9_]+)/g)) if (match[1] !== undefined) names.push(match[1])
	return names
}

/**
 * Build an OpenAPI 3.1 document from a route manifest.
 *
 * @param options - Routes, models, metadata.
 * @returns A serializable OpenAPI document.
 */
export function buildOpenApiDocument(options: OpenApiOptions): Record<string, unknown> {
	const info: OpenApiInfo = {
		title: options.info?.title ?? "Kwiva API",
		version: options.info?.version ?? "1.0.0",
	}
	if (options.info?.description !== undefined) info.description = options.info.description

	const paths: Record<string, Record<string, unknown>> = {}
	const tags = new Set<string>()

	for (const route of options.routes) {
		if (route.kind === "ws") continue
		const path = toOpenApiPath(route.path)
		const method = route.method.toLowerCase()
		const operation: Record<string, unknown> = {}
		if (route.summary !== undefined) operation.summary = route.summary
		if (route.description !== undefined) operation.description = route.description
		if (route.operationId !== undefined) operation.operationId = route.operationId
		if (route.deprecated === true) operation.deprecated = true
		if (route.tags.length > 0) operation.tags = route.tags
		for (const tag of route.tags) tags.add(tag)

		const params = pathParams(route.path).map((name) => ({ name, in: "path", required: true, schema: { type: "string" } }))
		if (params.length > 0) operation.parameters = params

		if (route.schemas.body !== undefined) {
			operation.requestBody = {
				content: { "application/json": { schema: { type: "object", additionalProperties: true } } },
			}
		}

		const successStatus = route.status ?? (route.method === "POST" ? 201 : 200)
		const responses: Record<string, unknown> = {}
		if (route.response !== undefined) {
			for (const [status, schema] of Object.entries(route.response)) {
				responses[status] = {
					description: "response",
					content: { "application/json": { schema: { ...("~standard" in (schema as object) ? {} : (schema as object)) } } },
				}
			}
		}
		if (responses[String(successStatus)] === undefined) {
			responses[String(successStatus)] = { description: "success" }
		}
		responses["422"] ??= { description: "validation error" }
		operation.responses = responses

		if (route.openAPI !== undefined) Object.assign(operation, route.openAPI)
		if (route.model !== undefined) operation["x-kwiva-model"] = route.model
		if (route.cache !== undefined) operation["x-kwiva-cache"] = route.cache
		if (route.rateLimit !== undefined) operation["x-kwiva-rate-limit"] = route.rateLimit

		;(paths[path] ??= {})[method] = operation
	}

	const components: Record<string, unknown> = {}
	if (options.models !== undefined && options.models.length > 0) {
		const schemas: Record<string, unknown> = {}
		for (const model of options.models) schemas[model.name] = modelToJsonSchema(model)
		components.schemas = schemas
	}

	const document: Record<string, unknown> = {
		openapi: "3.1.0",
		info,
		paths,
	}
	if (tags.size > 0) document.tags = [...tags].map((name) => ({ name }))
	if (Object.keys(components).length > 0) document.components = components
	if (options.servers !== undefined) document.servers = options.servers
	return document
}

/**
 * Render an HTML page embedding an API reference UI for a spec URL.
 *
 * @param ui - `"scalar"` or `"swagger"`.
 * @param specUrl - The URL of the OpenAPI JSON document.
 * @returns An HTML string.
 */
export function renderOpenApiUi(ui: "scalar" | "swagger", specUrl: string): string {
	if (ui === "swagger") {
		return `<!doctype html><html><head><meta charset="utf-8"><title>API Reference</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head>
<body><div id="swagger-ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({ url: ${JSON.stringify(specUrl)}, dom_id: '#swagger-ui' })</script>
</body></html>`
	}
	return `<!doctype html><html><head><meta charset="utf-8"><title>API Reference</title></head>
<body><script id="api-reference" data-url=${JSON.stringify(specUrl)}></script>
<script src="https://unpkg.com/@scalar/api-reference"></script></body></html>`
}
