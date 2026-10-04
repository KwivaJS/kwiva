// SSR state dehydration/hydration. Loader data + deferreds serialize into a
// `<script id="kwiva:state">` element and rehydrate into the client cache
// without a refetch. See docs/framework/frontend/02-ssr.md.

/** The DOM id of the serialized state element. */
export const STATE_ELEMENT_ID = "kwiva:state"

/**
 * The serializable SSR state transferred to the client.
 *
 * @see dehydrateState
 */
export interface DehydratedState {
	/** The matched pathname. */
	pathname: string
	/** Validated search params. */
	search: unknown
	/** Loader data (deferreds already resolved). */
	loaderData: unknown
	/** Dehydrated TanStack Query cache (data hooks). */
	query?: unknown
}

/** JSON replacer encoding `Date` values as tagged objects. */
function replacer(this: unknown, key: string, value: unknown): unknown {
	const source = (this ?? {}) as Record<string, unknown>
	const original = source[key]
	if (original instanceof Date) return { $type: "Date", iso: original.toISOString() }
	return value
}

/** JSON reviver restoring tagged `Date` values. */
function reviver(_key: string, value: unknown): unknown {
	if (typeof value === "object" && value !== null && (value as { $type?: unknown }).$type === "Date") {
		return new Date((value as { iso: string }).iso)
	}
	return value
}

/**
 * Serialize state to JSON (Dates are preserved through a typed reviver).
 *
 * @param state - The state to serialize.
 * @returns A JSON string.
 */
export function serializeState(state: DehydratedState): string {
	return JSON.stringify(state, replacer)
}

/**
 * Deserialize a state JSON string.
 *
 * @param json - The JSON string produced by `serializeState`.
 * @returns The state, or `undefined` when malformed.
 */
export function deserializeState(json: string): DehydratedState | undefined {
	try {
		return JSON.parse(json, reviver) as DehydratedState
	} catch {
		return undefined
	}
}

/**
 * Render the `<script>` element carrying the dehydrated state.
 *
 * `<` characters are escaped so the payload cannot break out of the script.
 *
 * @param state - The state to embed.
 * @returns An HTML `<script>` string.
 */
export function stateScript(state: DehydratedState): string {
	const json = serializeState(state).replace(/</g, "\\u003c")
	return `<script id="${STATE_ELEMENT_ID}" type="application/json">${json}</script>`
}

/**
 * Extract the dehydrated state from rendered HTML.
 *
 * @param html - The SSR HTML output.
 * @returns The state, or `undefined` when absent.
 */
export function extractState(html: string): DehydratedState | undefined {
	const pattern = new RegExp(`<script id="${STATE_ELEMENT_ID}" type="application/json">([\\s\\S]*?)</script>`)
	const match = html.match(pattern)
	if (match?.[1] === undefined) return undefined
	return deserializeState(match[1].replace(/\\u003c/g, "<"))
}
