// Wave C — @kwiva/auth: defineAuth (Better Auth engine), handler mounting,
// session resolution, and requireAuth.

import { describe, expect, test } from "bun:test"

import { compose, defineController } from "@kwiva/http"

import { defineAuth, requireAuth, sessionResolver } from "./index.js"

async function signUp(app: (request: Request) => Promise<Response>): Promise<string> {
	const response = await app(
		new Request("http://kwiva.test/api/auth/sign-up/email", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ email: "a@b.co", password: "password123", name: "A" }),
		}),
	)
	expect(response.status).toBe(200)
	const setCookie = response.headers.getSetCookie?.()[0] ?? response.headers.get("set-cookie")
	const cookie = (setCookie ?? "").split(";")[0] ?? ""
	expect(cookie).toContain(".")
	return cookie
}

describe("Wave C auth", () => {
	test("mounts sign-up/sign-in and resolves a session", async () => {
		const auth = defineAuth()
		const app = compose({ auth })

		const cookie = await signUp(app)

		const session = await auth.getSession(
			new Request("http://kwiva.test/", { headers: { cookie } }),
		)
		expect(session?.user).toBeTruthy()
		expect((session?.user as { email?: string }).email).toBe("a@b.co")

		const anonymous = await auth.getSession(new Request("http://kwiva.test/"))
		expect(anonymous).toBeNull()
	})

	test("sessionResolver attaches ctx.session", async () => {
		const auth = defineAuth()
		const app = compose({ auth })
		const cookie = await signUp(app)

		const app2 = compose({
			controllers: [
				defineController("me", (c) => ({
					index: c.get("/", (ctx) => ({ email: (ctx.session as { user?: { email?: string } })?.user?.email ?? null })),
				})),
			],
			auth,
			resolve: [sessionResolver(auth)],
		})
		const response = await app2(new Request("http://kwiva.test/me", { headers: { cookie } }))
		expect(await response.json()).toEqual({ email: "a@b.co" })
	})

	test("requireAuth returns 401 without a session and passes with one", async () => {
		const auth = defineAuth()
		const app = compose({ auth })
		const cookie = await signUp(app)

		const guarded = compose({
			controllers: [
				defineController("secure", (c) => ({
					index: c.get("/", (ctx) => ({ ok: true, email: (ctx.session as { user?: { email?: string } })?.user?.email }), {
						beforeHandle: requireAuth(auth),
					}),
				})),
			],
			auth,
		})

		expect((await guarded(new Request("http://kwiva.test/secure"))).status).toBe(401)
		const authed = await guarded(new Request("http://kwiva.test/secure", { headers: { cookie } }))
		expect(authed.status).toBe(200)
		expect(await authed.json()).toEqual({ ok: true, email: "a@b.co" })
	})
})
