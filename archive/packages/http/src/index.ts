/**
 * @module http
 *
 * The framework's owned HTTP API — `@kwiva/http`.
 *
 * Responsibilities:
 *
 * - `compose` — the request pipeline (matching, validation, execution, response shaping)
 * - `defineController` — the route-registration factory
 * - Error taxonomy, HTTP error classes, and response rendering
 * - Typed per-request context
 * - Query-string and cookie parsing/serialization
 * - The route manifest IR (source for the client and OpenAPI/MCP)
 * - IR → REST route generation (`generateModelRoutes`)
 *
 * App code imports from this package only; engines like Nitro and h3 stay
 * hidden behind this surface (ADR-0022/0023).
 * See docs/framework/foundation/04-framework-http.md.
 */

export {
	compose,
	type AppDefinition,
	type AppInput,
	type FetchHandler,
	type ComposedApp,
	type AuthContribution,
	type OpenApiMountOptions,
} from "./compose.js"

export {
	sse,
	stream,
	ndjson,
	encodeSseMessage,
	type SseMessage,
	type SseController,
} from "./stream.js"

export {
	parseAccept,
	selectMediaType,
	parseRequestBody,
	getFile,
	getFiles,
	type AcceptEntry,
} from "./negotiate.js"

export {
	buildOpenApiDocument,
	modelToJsonSchema,
	fieldToJsonSchema,
	toOpenApiPath,
	pathParams,
	renderOpenApiUi,
	type OpenApiInfo,
	type OpenApiOptions,
	type JsonSchema,
} from "./openapi.js"

export {
	corsHeaders,
	corsPreflight,
	resolveOrigin,
	RateLimiter,
	rateLimiter,
	defaultRateLimitKey,
	type RateLimitResult,
} from "./security.js"

export {
	MemoryCache,
	cacheStore,
	cacheKey,
	cachedResponse,
	cacheControlFor,
	parseCacheControl,
	isNoStore,
	weakEtag,
	isNotModified,
	notModified,
	withEtag,
	type CacheStore,
	type CachedResult,
	type CacheWriteOptions,
} from "./cache.js"

export {
	defineWebSocket,
	WebSocketRegistry,
	runUpgrade,
	createPeer,
	createMessage,
	type WebSocketHandler,
	type WebSocketPeer,
	type WebSocketMessage,
	type WebSocketRoute,
	type WebSocketUpgradeResult,
} from "./ws.js"

export { createBunWebSocketAdapter, type BunWebSocketAdapter } from "./ws-bun.js"

export {
	modelBinding,
	type BindableModel,
	type ModelBindingOptions,
} from "./resource.js"

export {
	defineApp,
	type KwivaApp,
	type DefineAppOptions,
	type Provider,
} from "./define-app.js"

export { boot, type BootOptions, type BootedApp } from "./boot.js"

export {
	defineController,
	isRouteDefinition,
	guard,
	defineMacro,
	macrosOf,
	type Controller,
	type ControllerBuilder,
	type ControllerOptions,
	type GuardOptions,
	type Macro,
	type MacroRegistry,
	type MacroOptions,
} from "./controller/index.js"

export { defineMiddleware, type Middleware, type MiddlewareHooks, type LifecycleStage } from "./middleware/index.js"

export {
	compileAppContext,
	attachContextValues,
	type AppContextOptions,
	type CompiledAppContext,
} from "./app-context.js"

export {
	type BeforeHook,
	type TransformHook,
	type AfterHook,
	type ResponseHook,
	type ErrorHook,
	type StopHook,
	type MacroFn,
	type MacroApplyContext,
	type Resolver,
} from "./lifecycle.js"

export {
	error,
	isErrorResponse,
	toErrorResponse,
	statusForCode,
	ERROR_STATUS,
	HttpError,
	BadRequestError,
	UnauthorizedError,
	ForbiddenError,
	NotFoundError,
	ConflictError,
	ValidationError,
	RateLimitedError,
	InternalError,
	type ErrorCode,
	type ErrorBody,
	type ErrorIssue,
	type ErrorResponse,
	type ErrorOptions,
} from "./error.js"

export {
	createContext,
	headersToRecord,
	type RequestContext,
	type ResponseState,
} from "./context.js"

export { parseQuery, stringifyQuery, queryValue, type QueryRecord, type QueryValue } from "./parse-query.js"

export {
	parseCookies,
	serializeCookie,
	cookieHeaders,
	type CookieOptions,
} from "./cookies.js"

export {
	buildManifest,
	schemasFromOptions,
	type HttpMethod,
	type RouteSchemas,
	type RouteOptions,
	type RouteHandler,
	type RouteManifestEntry,
	type RouteDefinition,
	type RouteManifest,
	type CacheRule,
	type CorsRule,
	type RateLimitRule,
} from "./manifest.js"

export { generateModelRoutes, type ModelRouteOptions } from "./dynamic-handle.js"

export { buildServer, type NitroServerOptions, type NitroServerResult } from "./nitro.js"

export {
	toEngineRouteRules,
	toRouteRules,
	mergeRouteRules,
	type RouteRules,
	type RouteRulesMap,
} from "./route-rules.js"
