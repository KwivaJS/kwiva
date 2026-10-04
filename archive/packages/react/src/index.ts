/**
 * @module react
 *
 * The `definePage` surface — `@kwiva/react`.
 *
 * This core is React-runtime-free: `definePage` declares a page, `loadPage`
 * runs its guards/loader, and `renderPage` orchestrates SSR with an injected
 * element renderer (the React binding supplies `react-dom/server`). React
 * components (`Link`, `Outlet`, hooks) layer on top.
 *
 * See docs/framework/frontend/01-routing.md and frontend/02-ssr.md.
 */

export {
	definePage,
	type PageDefinition,
	type HeadConfig,
	type PageRules,
	type LoaderDepsContext,
} from "./define-page.js"

export { loadPage, type LoadPageInput, type LoadPageResult } from "./load-page.js"

export {
	renderPage,
	type PageRenderer,
	type RenderPageOptions,
	type RenderPageResult,
} from "./ssr.js"

export {
	STATE_ELEMENT_ID,
	serializeState,
	deserializeState,
	stateScript,
	extractState,
	type DehydratedState,
} from "./state.js"

export {
	createQueryClient,
	resourceQueryKey,
	itemQueryKey,
	resourceQueryOptions,
	itemQueryOptions,
	resourceInfiniteQueryOptions,
	dehydrateQueries,
	hydrateQueries,
	QUERY_KEY_ROOT,
	type DataClient,
	type ResourceApi,
} from "./query.js"

export {
	QueryProvider,
	useList,
	useResource,
	useInfiniteList,
	useCreate,
	useUpdate,
	useDelete,
	useInvalidate,
	useQueryCache,
} from "./hooks.js"

export {
	createKwivaRouter,
	renderRouterToString,
	renderRouterToStream,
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
	type KwivaRouteSpec,
	type KwivaPageSpec,
	type KwivaRouterOptions,
} from "./router.js"

export { createSsrHandler, type SsrHandlerOptions } from "./ssr-handler.js"
