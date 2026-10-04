// Type-level test: `definePage` carries search/loaderData inference through the
// loader, head, and component. Typechecked by `bun run test:types`.
import { expectTypeOf, test } from "bun:test"
import type { StandardSchema } from "@kwiva/schema"

import { definePage } from "@kwiva/react"

declare const searchSchema: StandardSchema<{ page: number; q?: string }>

const page = definePage({
	validateSearch: searchSchema,
	beforeLoad: ({ session }) => {
		void session
	},
	loader: ({ params }) => ({ id: params.id, title: "Hello" }),
	head: ({ loaderData }) => ({ title: loaderData.title }),
	component: () => null,
	rules: { swr: 60 },
})

type HeadCtx = Parameters<NonNullable<typeof page.head>>[0]

test("definePage infers search + loaderData", () => {
	expectTypeOf<HeadCtx["search"]>().toEqualTypeOf<{ page: number; q?: string }>()
	expectTypeOf<HeadCtx["loaderData"]>().toEqualTypeOf<{ id: string | undefined; title: string }>()
	expectTypeOf<HeadCtx["params"]>().toEqualTypeOf<Record<string, string>>()
})
