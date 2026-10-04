// Public types for `@kwiva/client`. The client depends only on `@kwiva/core`
// (types-only edge per application/02); its response/error shapes are declared
// structurally here rather than imported from `@kwiva/http`.

/**
 * A single validation issue reported in a client error.
 *
 * Mirror of the server's `ErrorIssue`; declared structurally here so
 * `@kwiva/client` needs no dependency on `@kwiva/http`.
 *
 * @see ClientErrorBody
 */
export interface ClientIssue {
	/** Path segments locating the offending value. */
	path: Array<string | number>
	/** Human-readable description of the failure. */
	message: string
}

/**
 * The error payload carried by a non-2xx response.
 *
 * @see ClientIssue
 * @see ApiResponse
 */
export interface ClientErrorBody {
	/** The server's taxonomy code (e.g. `"NOT_FOUND"`). */
	code: string
	/** Human-readable message. */
	message?: string
	/** Validation issues (present for `422` responses). */
	issues?: ClientIssue[]
	/** The server-side request id, when provided. */
	requestId?: string
}

/**
 * Discriminated response: exactly one of `data` or `error` is present.
 *
 * Every client call resolves to this union so the success and error paths
 * are mutually exclusive at the type level.
 *
 * @typeParam T - The payload returned on success.
 */
export type ApiResponse<T> =
	| { data: T; error?: undefined }
	| { data?: undefined; error: ClientErrorBody }

/**
 * A paginated result, mirroring the server's `{ data, total, page, lastPage }`.
 *
 * @typeParam T - The row type.
 *
 * @see ModelRoutes.list
 */
export interface Paginated<T> {
	/** The rows for the current page. */
	data: T[]
	/** Total rows matching the query. */
	total: number
	/** The current page number (1-based). */
	page: number
	/** The last available page. */
	lastPage: number
}

/**
 * Query options for `list`, serialized to URL query parameters.
 *
 * `where` and `orderBy` are JSON-encoded; `with` is comma-joined when it's an
 * array.
 *
 * @see ModelRoutes.list
 */
export interface ListQuery {
	/** Page number (1-based). */
	page?: number
	/** Rows per page. */
	limit?: number
	/** Field → value equality filters passed as the `where` parameter. */
	where?: Record<string, unknown>
	/** Field → direction ordering passed as the `orderBy` parameter. */
	orderBy?: Record<string, "asc" | "desc">
	/** Relation names to eager-load (CSV or array). */
	with?: string | string[]
	/** Full-text search term. */
	q?: string
}

/**
 * The five REST operations exposed per resource namespace.
 *
 * Each method returns a discriminated `ApiResponse` and throws only on
 * transport-level failures (network errors), never on HTTP status.
 *
 * @typeParam TRow - The row type for this resource.
 *
 * @see Client
 * @see ApiResponse
 */
export interface ModelRoutes<TRow> {
	/** `GET /:prefix/:name` with optional `ListQuery`. */
	list(query?: ListQuery): Promise<ApiResponse<Paginated<TRow>>>
	/** `GET /:prefix/:name/:id`. */
	get(id: string): Promise<ApiResponse<TRow>>
	/** `POST /:prefix/:name`. */
	create(data: Partial<TRow>): Promise<ApiResponse<TRow>>
	/** `PATCH /:prefix/:name/:id`. */
	update(id: string, data: Partial<TRow>): Promise<ApiResponse<TRow>>
	/** `DELETE /:prefix/:name/:id`. */
	delete(id: string): Promise<ApiResponse<null>>
}

type RowOf<M> = M extends { _row?: infer R }
	? [unknown] extends [R]
		? Record<string, unknown>
		: R
	: Record<string, unknown>

/**
 * The typed client: one `ModelRoutes` namespace per resource.
 *
 * Built from the models passed to `createClient`; each model's phantom `_row`
 * type drives that namespace's row typing (falling back to
 * `Record<string, unknown>`).
 *
 * @typeParam TModels - The model map from `createClient`.
 *
 * @see createClient
 */
export type Client<TModels extends Record<string, unknown>> = {
	[K in keyof TModels]: ModelRoutes<RowOf<TModels[K]>>
}
