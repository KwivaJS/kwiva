import { createSsrHandler, createQueryClient } from "@kwiva/react"
import { createClient } from "@kwiva/client"
import { defineAuth, tenantResolver } from "@kwiva/auth"
import { defineApp, compose, generateModelRoutes } from "@kwiva/http"
import { models } from "@kwiva/data"

import Todos from "../app/models/todos.js"
import { pages, rootComponent } from "../ui/pages.js"

// In-process API client for SSR loaders (same generated routes as the app).
const apiHandler = compose({ routes: generateModelRoutes(models()) })
const client = createClient({ models: { todos: Todos }, handler: apiHandler })

// Auth + tenancy are configured in `src/config/auth.ts` / `tenancy.ts`.
const auth = defineAuth()

export const app = defineApp({
	state: { startedAt: Date.now() },
	auth,
	resolve: [tenantResolver(auth, { mode: "org" })],
	ssr: createSsrHandler({
		pages,
		client,
		queryClient: createQueryClient(),
		rootComponent: rootComponent(),
	}),
})