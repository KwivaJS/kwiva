// React routing binding — maps Kwiva `definePage` specs onto a TanStack Router
// route tree (the hybrid: owned authoring surface, TanStack engine). Loaders,
// guards, and search validation run through the engine, and our
// redirect/notFound signals are translated to TanStack's.
//
// Written with `createElement` (no JSX) so no JSX build config is required.
// See docs/framework/frontend/01-routing.md.

import { createElement, type ReactNode } from "react"
import { renderToReadableStream, renderToString } from "react-dom/server"
import {
	Outlet,
	RouterProvider,
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	notFound,
	redirect,
} from "@tanstack/react-router"

import { RedirectSignal, NotFoundSignal, validateSearch, type RouterContext } from "@kwiva/router"

// Curated engine surface re-exported so app code imports only `@kwiva/react`.
export {
	Link,
	Outlet,
	RouterProvider,
	useLoaderData,
	useMatch,
	useNavigate,
	useParams,
	useRouter,
	useRouterState,
	useSearch,
	createBrowserHistory,
	createMemoryHistory,
	redirect,
	notFound,
} from "@tanstack/react-router"

/** The page fields the routing binding consumes (avoids `head` invariance). */
export interface KwivaPageSpec {
	validateSearch?: unknown
	beforeLoad?: (ctx: RouterContext) => void | Promise<void>
	loader?: (ctx: RouterContext) => unknown | Promise<unknown>
	component?: unknown
	errorComponent?: unknown
	pendingComponent?: unknown
	notFoundComponent?: unknown
}

/** A route spec: a full path pattern + its page definition. */
export interface KwivaRouteSpec {
	/** Full path pattern, e.g. `/`, `/posts/$id`. */
	path: string
	/** The page definition. */
	page: KwivaPageSpec
}

/** Options for `createKwivaRouter`. */
export interface KwivaRouterOptions {
	/** Router context (session, client, config, …). */
	context?: unknown
	/** Initial entries (memory history; default `['/']`). */
	initialEntries?: string[]
	/** A custom history (default `createMemoryHistory`). */
	history?: unknown
	/** Base path prefix. */
	basepath?: string
	/**
	 * The root-route component (renders `<Outlet/>` inside the document +
	 * providers). Defaults to a bare `<Outlet/>`.
	 */
	rootComponent?: () => ReactNode
	/** Dehydrated loader data for the initial SSR page (client hydration). */
	hydratedData?: unknown
	/** The pathname that `hydratedData` corresponds to. */
	hydratedPathname?: string
}

type LoaderArgs = {
	location: { pathname: string; searchStr?: string; hash?: string }
	params: Record<string, string>
	context: unknown
	search?: unknown
}

/** Translate our redirect/notFound signals into TanStack's. */
async function runOwned<T>(fn: () => T | Promise<T>): Promise<T> {
	try {
		return await fn()
	} catch (thrown) {
		if (thrown instanceof RedirectSignal) {
			throw redirect({ to: thrown.to, status: thrown.status, replace: thrown.replace } as never)
		}
		if (thrown instanceof NotFoundSignal) throw notFound()
		throw thrown
	}
}

/** Build the owned `RouterContext` from TanStack loader args. */
function toOwnedContext(args: LoaderArgs): RouterContext {
	const context = (args.context ?? {}) as Record<string, unknown>
	return {
		...context,
		pathname: args.location.pathname,
		params: args.params,
		search: args.search ?? {},
		location: {
			pathname: args.location.pathname,
			search: args.location.searchStr ?? "",
			hash: args.location.hash ?? "",
		},
	}
}

/**
 * Create a TanStack Router from `definePage` specs.
 *
 * @param specs - The routes.
 * @param options - Context/history/basepath.
 * @returns A TanStack router instance (pass to `RouterProvider`).
 */
export function createKwivaRouter(specs: readonly KwivaRouteSpec[], options: KwivaRouterOptions = {}): unknown {
	const rootRoute = createRootRoute({
		component: (options.rootComponent as never) ?? (() => createElement(Outlet)),
	})

	const routes = specs.map((spec) =>
		createRoute({
			getParentRoute: () => rootRoute,
			path: spec.path,
			...(spec.page.validateSearch !== undefined
				? {
						validateSearch: (search: Record<string, unknown>) =>
							validateSearch(spec.page.validateSearch as never, search as never),
					}
				: {}),
			...(spec.page.beforeLoad !== undefined
				? {
						beforeLoad: (args: LoaderArgs) => runOwned(() => spec.page.beforeLoad!(toOwnedContext(args))),
					}
				: {}),
			...(spec.page.loader !== undefined
				? {
						loader: (args: LoaderArgs) =>
							runOwned(async () => {
								if (
									options.hydratedPathname === args.location.pathname &&
									options.hydratedData !== undefined
								) {
									return options.hydratedData
								}
								return spec.page.loader!(toOwnedContext(args))
							}),
					}
				: {}),
			...(spec.page.component !== undefined ? { component: spec.page.component as never } : {}),
			...(spec.page.errorComponent !== undefined ? { errorComponent: spec.page.errorComponent as never } : {}),
			...(spec.page.pendingComponent !== undefined ? { pendingComponent: spec.page.pendingComponent as never } : {}),
			...(spec.page.notFoundComponent !== undefined
				? { notFoundComponent: spec.page.notFoundComponent as never }
				: {}),
		} as never),
	)

	const routeTree = rootRoute.addChildren(routes as never)
	const history =
		options.history ?? createMemoryHistory({ initialEntries: options.initialEntries ?? ["/"] })

	return createRouter({
		routeTree: routeTree as never,
		history: history as never,
		context: options.context as never,
		defaultNotFoundComponent: () => createElement("div", { style: { padding: "2rem", fontFamily: "system-ui" } },
			createElement("h1", null, "404"),
			createElement("p", null, "Page not found."),
		),
		...(options.basepath !== undefined ? { basepath: options.basepath } : {}),
	} as never)
}

/**
 * Render a router to an HTML string (SSR, non-streaming). Loads the router
 * (running loaders/guards) first.
 *
 * @param router - The router from `createKwivaRouter`.
 * @returns The rendered HTML.
 */
export async function renderRouterToString(router: unknown): Promise<string> {
	await (router as { load?: () => Promise<void> }).load?.()
	return renderToString(createElement(RouterProvider, { router: router as never }))
}

/**
 * Render a router to a streaming `ReadableStream` (SSR, streaming). Loads the
 * router first so blocking data is ready and Suspense boundaries stream.
 *
 * @param router - The router from `createKwivaRouter`.
 * @returns A `ReadableStream` of the HTML response body.
 */
export async function renderRouterToStream(router: unknown): Promise<ReadableStream<Uint8Array>> {
	await (router as { load?: () => Promise<void> }).load?.()
	return renderToReadableStream(createElement(RouterProvider, { router: router as never }))
}
