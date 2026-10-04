import { describe, expect, expectTypeOf, test } from "bun:test"
import * as v from "valibot"

import { makeFieldApi } from "./fields.js"
import { isStandardSchema, validateSync } from "./validation.js"

const f = makeFieldApi()

describe("field factories", () => {
	test("each scalar factory sets the right kind and default flags", () => {
		expect(f.string().desc).toMatchObject({ kind: "string", optional: false, primaryKey: false })
		expect(f.text().desc.kind).toBe("text")
		expect(f.integer().desc.kind).toBe("integer")
		expect(f.float().desc.kind).toBe("float")
		expect(f.boolean().desc.kind).toBe("boolean")
		expect(f.timestamp().desc.kind).toBe("timestamp")
		expect(f.date().desc.kind).toBe("date")
		expect(f.uuid().desc.kind).toBe("uuid")
		expect(f.ulid().desc.kind).toBe("ulid")
		expect(f.bytes().desc.kind).toBe("bytes")
		expect(f.json().desc.kind).toBe("json")
	})

	test("f.id() is a uuid primary key by default", () => {
		const id = f.id()
		expect(id.desc.kind).toBe("uuid")
		expect(id.desc.primaryKey).toBe(true)
		expect(id.desc.autoincrement).toBe(false)
	})

	test("f.id('autoincrement') is an integer pk", () => {
		const id = f.id("autoincrement")
		expect(id.desc.kind).toBe("integer")
		expect(id.desc.primaryKey).toBe(true)
		expect(id.desc.autoincrement).toBe(true)
	})

	test("f.enum captures its values", () => {
		const status = f.enum("draft", "published", "archived")
		expect(status.desc.kind).toBe("enum")
		expect(status.desc.enumValues).toEqual(["draft", "published", "archived"])
	})

	test("modifiers are immutable and chainable", () => {
		const base = f.boolean()
		const modified = base.default(false).indexed().unique().description("a flag")
		expect(base.desc.hasDefault).toBe(false)
		expect(modified.desc.hasDefault).toBe(true)
		expect(modified.desc.defaultValue).toBe(false)
		expect(modified.desc.indexed).toBe(true)
		expect(modified.desc.unique).toBe(true)
		expect(modified.desc.description).toBe("a flag")
	})

	test("optional() marks the field optional", () => {
		expect(f.text().optional().desc.optional).toBe(true)
		expect(f.text().desc.optional).toBe(false)
	})
})

describe("validation", () => {
	test("chain callback produces a working Standard Schema", () => {
		const title = f.string().validation((s) => s.min(1).max(5))
		expect(isStandardSchema(title.desc.schema)).toBe(true)
		expect(title.desc.constraints).toEqual({ minLength: 1, maxLength: 5 })
		const schema = title.desc.schema!
		expect(validateSync(schema, "abc").success).toBe(true)
		expect(validateSync(schema, "").success).toBe(false)
		expect(validateSync(schema, "abcdef").success).toBe(false)
	})

	test("numeric fields interpret min/max as value bounds", () => {
		const views = f.integer().validation((s) => s.min(0).max(10))
		expect(views.desc.constraints).toEqual({ min: 0, max: 10 })
		const schema = views.desc.schema!
		expect(validateSync(schema, 5).success).toBe(true)
		expect(validateSync(schema, -1).success).toBe(false)
	})

	test("accepts an externally-authored Standard Schema (valibot)", () => {
		const email = f.string().validation(v.pipe(v.string(), v.email()))
		expect(email.desc.schema).toBeDefined()
		expect(validateSync(email.desc.schema!, "a@b.dev").success).toBe(true)
		expect(validateSync(email.desc.schema!, "nope").success).toBe(false)
	})

	test("rejects non-schema arguments", () => {
		// @ts-expect-error runtime guard for JS callers
		expect(() => f.string().validation(42)).toThrow(TypeError)
	})

	test("validation infers the callback's output type", () => {
		const chained = f.string().validation((s) => s.min(1))
		expectTypeOf(chained.desc._type).toEqualTypeOf<string | undefined>()
	})
})
