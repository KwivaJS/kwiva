// Wave B — React routing binding: definePage specs → TanStack router → SSR.

import { describe, expect, test } from "bun:test"
import { createElement } from "react"
import { renderToString } from "react-dom/server"

import { definePage } from "./define-page.js"
import { RouterProvider, createKwivaRouter, renderRouterToStream, useParams } from "./router.js"

describe("Wave B router binding", () => {
	test("builds + loads a TanStack router from definePage specs", async () => {
		const Home = () => createElement("h1", null, "home")
		const Post = () => {
			const params = useParams({ strict: false }) as { id?: string }
			return createElement("h2", null, `post ${params.id ?? "?"}`)
		}
		const router = createKwivaRouter(
			[
				{ path: "/", page: definePage({ component: Home }) },
				{
					path: "/posts/$id",
					page: definePage({ component: Post, loader: ({ params }) => ({ id: params.id }) }),
				},
			],
			{ initialEntries: ["/posts/42"] },
		) as {
			load: () => Promise<void>
			state: { matches: Array<{ loaderData?: unknown }> }
		}

		await router.load()

		const html = renderToString(createElement(RouterProvider, { router: router as never }))
		expect(html).toContain("post 42")

		const last = router.state.matches[router.state.matches.length - 1]
		expect(last?.loaderData).toEqual({ id: "42" })
	})

	test("streams SSR output", async () => {
		const Home = () => createElement("h1", null, "streamed home")
		const router = createKwivaRouter([{ path: "/", page: definePage({ component: Home }) }], {
			initialEntries: ["/"],
		})
		const stream = await renderRouterToStream(router)
		const html = await new Response(stream).text()
		expect(html).toContain("streamed home")
	})
})
