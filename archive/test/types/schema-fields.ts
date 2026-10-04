// B005 type-level test: field types and `.validation()` inference flow without `any`.
import { expectTypeOf, test } from "bun:test"

import { compileModel, makeFieldApi } from "@kwiva/schema"
import type { FieldBuilder } from "@kwiva/schema"

test("@kwiva/schema — field types infer", () => {
	const f = makeFieldApi()

	expectTypeOf(f.string()).toMatchTypeOf<FieldBuilder<string>>()
	expectTypeOf(f.integer()).toMatchTypeOf<FieldBuilder<number>>()
	expectTypeOf(f.boolean()).toMatchTypeOf<FieldBuilder<boolean>>()
	expectTypeOf(f.timestamp()).toMatchTypeOf<FieldBuilder<Date>>()
	expectTypeOf(f.bytes()).toMatchTypeOf<FieldBuilder<Uint8Array>>()
	expectTypeOf(f.enum("draft", "published")).toMatchTypeOf<FieldBuilder<"draft" | "published">>()
	expectTypeOf(f.json<{ a: number }>()).toMatchTypeOf<FieldBuilder<{ a: number }>>()

	const optional = f.text().optional()
	expectTypeOf(optional.desc._type).toEqualTypeOf<string | undefined>()

	const validated = f.string().validation((s) => s.min(1).max(10))
	expectTypeOf(validated.desc._type).toEqualTypeOf<string | undefined>()

	const compiled = compileModel("todos", (f) => ({
		id: f.id(),
		title: f.string().validation((s) => s.min(1)),
	}))
	expectTypeOf(compiled.name).toEqualTypeOf<string>()
})
