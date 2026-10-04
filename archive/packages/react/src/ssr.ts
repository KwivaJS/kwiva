// SSR orchestration — load a page, render it, dehydrate loader data, and
// assemble the HTML response. The actual element renderer is injected (the
// React binding supplies `react-dom/server`), keeping this core portable.
// See docs/framework/frontend/02-ssr.md and ADR-0006.

import { resolveData } from "@kwiva/router"

import type { PageDefinition } from "./define-page.js"
import { loadPage, type LoadPageInput, type LoadPageResult } from "./load-page.js"
import { stateScript, type DehydratedState } from "./state.js"

/**
 * The renderer injected by the React binding.
 *
 * @see RenderPageOptions.render
 */
export type PageRenderer = (
	page: PageDefinition,
	result: LoadPageResult<unknown, unknown>,
) => string | Promise<string>

/** Options for `renderPage`. */
export interface RenderPageOptions {
	/** Renders the page to HTML (supplied by the React binding). */
	render: PageRenderer
	/**
	 * Resolve deferred values before rendering (default `true`). Set `false`
	 * to keep `stream()` values pending for Suspense-streamed output.
	 */
	resolveDeferreds?: boolean
	/** Inject the dehydrated-state script before `</body>` (default `true`). */
	injectState?: boolean
}

/** The result of an SSR page render. */
export interface RenderPageResult {
	/** The HTML (with the state script injected when enabled). */
	html: string
	/** The dehydrated state embedded in the HTML. */
	state: DehydratedState
	/** Response status. */
	status: number
	/** Response headers. */
	headers: Record<string, string>
}

/**
 * Render a page for SSR.
 *
 * Pipeline: `loadPage` (search → beforeLoad → loader → head) → optional
 * deferred resolution → injected renderer → state dehydration.
 *
 * @param page - The page definition.
 * @param input - Params/search/session/client/context.
 * @param options - Renderer + resolution/injection switches.
 * @returns The HTML, dehydrated state, and response metadata.
 */
export async function renderPage<
	TSearch = unknown,
	TLoaderData = unknown,
	TParams extends Record<string, string> = Record<string, string>,
>(
	page: PageDefinition<TSearch, TLoaderData, TParams>,
	input: LoadPageInput = {},
	options: RenderPageOptions,
): Promise<RenderPageResult> {
	const result = await loadPage(page, input)
	const loaderData =
		options.resolveDeferreds === false ? result.loaderData : await resolveData(result.loaderData)
	const rendered = { ...result, loaderData, ...(result.head !== undefined ? { head: result.head } : {}) }
	const html = await options.render(
		page as unknown as PageDefinition,
		rendered as unknown as LoadPageResult<unknown, unknown>,
	)
	const state: DehydratedState = {
		pathname: input.pathname ?? "/",
		search: result.search,
		loaderData,
	}
	const finalHtml =
		options.injectState === false || !html.includes("</body>")
			? html
			: html.replace("</body>", `${stateScript(state)}</body>`)
	return {
		html: finalHtml,
		state,
		status: 200,
		headers: { "content-type": "text/html; charset=utf-8" },
	}
}
