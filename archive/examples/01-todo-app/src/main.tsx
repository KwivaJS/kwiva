// Client entry — hydrates the SSR document. The root component on this side is
// the identical `KwivaRoot` shell used by the server, so the React hydration
// tree matches; the dehydrated state (`#kwiva:state`) seeds the Query cache.

import { createElement } from "react"
import { hydrateRoot } from "react-dom/client"

import "@kwiva/ui/styles.css"
import {
	createBrowserHistory,
	createKwivaRouter,
	createQueryClient,
	deserializeState,
	hydrateQueries,
	RouterProvider,
} from "@kwiva/react"

import { pages, rootComponent } from "./ui/pages.js"

const stateElement = document.getElementById("kwiva:state")
const queryClient = createQueryClient()
let hydratedData: unknown
let hydratedPathname: string | undefined
if (stateElement?.textContent !== undefined && stateElement.textContent !== "") {
	const state = deserializeState(stateElement.textContent)
	if (state?.query !== undefined) hydrateQueries(queryClient, state.query)
	hydratedData = state?.loaderData
	hydratedPathname = state?.pathname
}

const router = createKwivaRouter(pages, {
	history: createBrowserHistory(),
	rootComponent: rootComponent(queryClient),
	hydratedData,
	hydratedPathname,
})

hydrateRoot(document, createElement(RouterProvider, { router }))