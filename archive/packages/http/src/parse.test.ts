import { describe, expect, test } from "bun:test"

import { parseQuery, stringifyQuery, queryValue } from "./parse-query.js"
import { parseCookies, serializeCookie } from "./cookies.js"

describe("parseQuery", () => {
	test("parses simple and repeated keys", () => {
		expect(parseQuery("?page=2&limit=20")).toEqual({ page: "2", limit: "20" })
		expect(parseQuery("tag=a&tag=b")).toEqual({ tag: ["a", "b"] })
	})

	test("decodes percent-encoding and plus", () => {
		expect(parseQuery("q=hello+world&x=a%2Fb")).toEqual({ q: "hello world", x: "a/b" })
	})

	test("handles empty, keyless and valueless pairs", () => {
		expect(parseQuery("")).toEqual({})
		expect(parseQuery("?flag&empty=")).toEqual({ flag: "", empty: "" })
	})

	test("round-trips through stringifyQuery and queryValue", () => {
		const record = parseQuery("a=1&b=2&b=3")
		expect(parseQuery(stringifyQuery(record))).toEqual(record)
		expect(queryValue(record, "b")).toBe("2")
		expect(queryValue(record, "missing")).toBeUndefined()
	})
})

describe("cookies", () => {
	test("parses a Cookie header", () => {
		expect(parseCookies("a=1; b=two%20words")).toEqual({ a: "1", b: "two words" })
		expect(parseCookies(null)).toEqual({})
	})

	test("serializes a Set-Cookie value with options", () => {
		const cookie = serializeCookie("sid", "abc", { httpOnly: true, secure: true, sameSite: "lax", maxAge: 60 })
		expect(cookie).toContain("sid=abc")
		expect(cookie).toContain("HttpOnly")
		expect(cookie).toContain("Secure")
		expect(cookie).toContain("SameSite=Lax")
		expect(cookie).toContain("Max-Age=60")
		expect(cookie).toContain("Path=/")
	})
})
