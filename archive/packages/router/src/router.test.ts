// Router core tests — matching, history, search validation, loaders/guards.
// See docs/framework/frontend/01-routing.md.

import { describe, expect, test } from "bun:test"
import type { StandardSchema } from "@kwiva/schema"

import {
	createMemoryHistory,
	createRouter,
	fileToRoute,
	generateRouteTreeTypes,
	paramsOf,
	scanPageFiles,
	isDeferred,
	matchPath,
	matchRoutes,
	notFound,
	NotFoundSignal,
	parseSearch,
	redirect,
	RedirectSignal,
	resolveData,
	runBeforeLoad,
	runLoaders,
	stream,
	validateSearch,
} from "./index.js"

describe("matching", () => {
	test("static, param, and splat patterns", () => {
		expect(matchPath("/posts", "/posts")).toEqual({ params: {}, score: 3 })
		expect(matchPath("/posts/$id", "/posts/42")?.params).toEqual({ id: "42" })
		expect(matchPath("/files/$", "/files/a/b/c")?.splat).toBe("a/b/c")
		expect(matchPath("/posts/$id", "/other/42")).toBeNull()
	})

	test("static beats param beats splat", () => {
		const routes = [
			{ id: "splat", path: "/files/$" },
			{ id: "param", path: "/files/$name" },
			{ id: "static", path: "/files/special" },
		]
		const matches = matchRoutes(routes, "/files/special")
		expect(matches.map((m) => m.route.id)).toEqual(["static", "param", "splat"])
	})

	test("nested records flatten to absolute paths", () => {
		const matches = matchRoutes(
			[{ id: "root", path: "/", children: [{ id: "posts", path: "posts", children: [{ id: "post", path: "$id" }] }] }],
			"/posts/7",
		)
		expect(matches[0]!.route.id).toBe("post")
		expect(matches[0]!.params.id).toBe("7")
	})

	test("createRouter resolves params + search", () => {
		const router = createRouter([{ id: "post", path: "/posts/$id" }])
		const resolved = router.resolve("/posts/9", "?page=2")
		expect(resolved.params.id).toBe("9")
		expect(resolved.search.page).toBe("2")
	})
})

describe("history", () => {
	test("memory history pushes/replaces/back and notifies", () => {
		const history = createMemoryHistory("/")
		const seen: string[] = []
		history.listen((location) => seen.push(location.pathname))
		history.push("/posts")
		history.push("/posts/1")
		history.back()
		history.replace("/about")
		expect(seen).toEqual(["/posts", "/posts/1", "/posts", "/about"])
		expect(history.location.pathname).toBe("/about")
	})
})

describe("search + validation", () => {
	test("parseSearch handles repeats", () => {
		expect(parseSearch("?a=1&b=2&b=3")).toEqual({ a: "1", b: ["2", "3"] })
	})

	test("validateSearch returns typed values and throws on failure", () => {
		const schema = {
			"~standard": {
				version: 1 as const,
				vendor: "test",
				validate: (value: unknown) => ({ value }),
			},
		} as unknown as StandardSchema<{ page: string }>
		expect(validateSearch(schema, { page: "2" })).toEqual({ page: "2" })

		const strict = {
			"~standard": {
				version: 1 as const,
				vendor: "test",
				validate: () => ({ issues: [{ message: "nope", path: ["page"] }] }),
			},
		} as unknown as StandardSchema<unknown>
		expect(() => validateSearch(strict, {})).toThrow()
	})
})

describe("loaders + guards", () => {
	test("runLoaders runs in parallel preserving order", async () => {
		const results = await runLoaders([async () => 1, () => 2, async () => 3], {
			pathname: "/",
			params: {},
			search: {},
			location: { pathname: "/", search: "", hash: "" },
		})
		expect(results).toEqual([1, 2, 3])
	})

	test("redirect + notFound signals", () => {
		expect(redirect({ to: "/login" })).toBeInstanceOf(RedirectSignal)
		expect(notFound()).toBeInstanceOf(NotFoundSignal)
		expect(() => {
			throw redirect({ to: "/login", status: 307 })
		}).toThrow(RedirectSignal)
	})

	test("beforeLoad guards run in order", async () => {
		const order: number[] = []
		await runBeforeLoad([() => void order.push(1), async () => void order.push(2)], {
			pathname: "/",
			params: {},
			search: {},
			location: { pathname: "/", search: "", hash: "" },
		})
		expect(order).toEqual([1, 2])
	})

	test("stream/resolveData resolves deferred values", async () => {
		const deferred = stream(Promise.resolve("later"))
		expect(isDeferred(deferred)).toBe(true)
		const data = await resolveData({ blocking: 1, deferred })
		expect(data).toEqual({ blocking: 1, deferred: "later" })
	})
})

describe("file-based routing scanner", () => {
	test("maps file conventions to patterns", () => {
		expect(fileToRoute("index.tsx")?.path).toBe("/")
		expect(fileToRoute("about.tsx")?.path).toBe("/about")
		expect(fileToRoute("posts.index.tsx")?.path).toBe("/posts")
		expect(fileToRoute("posts.$id.tsx")?.path).toBe("/posts/$id")
		expect(fileToRoute("posts.$id.edit.tsx")?.path).toBe("/posts/$id/edit")
		expect(fileToRoute("files.$.tsx")?.path).toBe("/files/$")
		expect(fileToRoute("settings/profile.tsx")?.path).toBe("/settings/profile")
		expect(fileToRoute("(marketing)/about.tsx")?.path).toBe("/about")
		expect(fileToRoute("__root.tsx")?.path).toBe("/")
		expect(fileToRoute("README.md")).toBeNull()
	})

	test("scanPageFiles + codegen", () => {
		const records = scanPageFiles(["index.tsx", "posts.$id.tsx", "__root.tsx"])
		expect(records.length).toBe(3)
		expect(paramsOf("/posts/$id/edit")).toEqual(["id"])
		const types = generateRouteTreeTypes(records)
		expect(types).toContain('"posts.$id": { path: "/posts/$id"; params: { id: string } }')
		expect(types).toContain("KwivaRoutePath")
	})
})
