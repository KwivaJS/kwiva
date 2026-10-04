/**
 * @module client
 *
 * The typed RPC client — `@kwiva/client`.
 *
 * No codegen, no build step: the client is inferred from the app's models and
 * composes with `@kwiva/http`'s `compose(app)` handler in-process (SSR-safe)
 * or via `fetch`. Responses are discriminated `ApiResponse`s.
 *
 * Depends only on `@kwiva/core` (types-only edge).
 * See docs/framework/server/03-api-design.md.
 */

export { createClient, type CreateClientOptions, type FetchHandler } from "./create-client.js"

export type {
	ApiResponse,
	Client,
	ClientErrorBody,
	ClientIssue,
	ListQuery,
	ModelRoutes,
	Paginated,
} from "./types.js"
