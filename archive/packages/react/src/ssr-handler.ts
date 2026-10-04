// SSR request handler — matches a page route, runs loaders/guards through the
// TanStack engine, streams the React HTML, and appends the dehydrated state
// (loader data + data-hook query cache) for hydration.
// See docs/framework/frontend/02-ssr.md.

import { createElement, type ReactNode } from "react"
import { renderToReadableStream } from "react-dom/server"
import { RouterProvider } from "@tanstack/react-router"
import type { QueryClient } from "@tanstack/react-query"

import { dehydrateQueries } from "./query.js"
import { createKwivaRouter, type KwivaRouteSpec } from "./router.js"
import { stateScript } from "./state.js"

const HTML_HEADERS = { "content-type": "text/html; charset=utf-8" }

/** Options for `createSsrHandler`. */
export interface SsrHandlerOptions {
	/** The declared pages. */
	pages: readonly KwivaRouteSpec[]
	/** The typed API client injected into router context (loaders). */
	client?: unknown
	/** The per-request QueryClient whose cache is dehydrated into the response. */
	queryClient?: QueryClient
	/** Extra router context (session, config, …). */
	context?: Record<string, unknown>
	/** Skip injecting the dehydrated-state script (default `false`). */
	injectState?: boolean
	/** The root-route component (document shell + providers). */
	rootComponent?: () => ReactNode
}

/**
 * Create a web-standard SSR handler for a set of pages.
 *
 * The returned `(Request) => Promise<Response>` streams server-rendered HTML
 * and (by default) appends `<script id="kwiva:state">` carrying loader data +
 * the dehydrated data-hook cache — hydration is a cache transfer, not refetch.
 *
 * @param options - Pages/client/queryClient/context.
 * @returns A fetch-compatible SSR handler.
 */
export function createSsrHandler(options: SsrHandlerOptions): (request: Request) => Promise<Response> {
	return async (request: Request): Promise<Response> => {
		const url = new URL(request.url)
		const context = {
			request,
			...(options.context ?? {}),
			...(options.client !== undefined ? { client: options.client } : {}),
		}
		const router = createKwivaRouter(options.pages, {
			initialEntries: [`${url.pathname}${url.search}`],
			context,
			...(options.rootComponent !== undefined ? { rootComponent: options.rootComponent } : {}),
		}) as {
			load?: () => Promise<void>
			state: { matches: Array<{ loaderData?: unknown; search?: unknown }> }
		}
		await router.load?.()

		const rendered = await renderToReadableStream(createElement(RouterProvider, { router: router as never }))
		if (options.injectState === false) return new Response(rendered, { headers: HTML_HEADERS })

		const last = router.state.matches[router.state.matches.length - 1]
		const tail = new TextEncoder().encode(
			stateScript({
				pathname: url.pathname,
				search: last?.search ?? {},
				loaderData: last?.loaderData,
				...(options.queryClient !== undefined ? { query: dehydrateQueries(options.queryClient) } : {}),
			}),
		)

		const body = new ReadableStream<Uint8Array>({
			async start(controller) {
				const reader = rendered.getReader()
				for (;;) {
					const { done, value } = await reader.read()
					if (done) break
					controller.enqueue(value)
				}
				controller.enqueue(tail)
				controller.close()
			},
		})
		return new Response(body, { headers: HTML_HEADERS })
	}
}
