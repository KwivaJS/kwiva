// Wave C — tenancy via the Better Auth organization plugin (org = tenant) plus
// the configurable resolver (fixed/header/path/domain/none).

import { describe, expect, test } from "bun:test"

import { compose, defineController, type RequestContext } from "@kwiva/http"

import { defineAuth, tenantResolver } from "./index.js"

/** A minimal cookie jar for the auth flow. */
class Jar {
	private readonly jar = new Map<string, string>()
	capture(response: Response): void {
		for (const cookie of response.headers.getSetCookie?.() ?? []) {
			const [pair] = cookie.split(";")
			if (pair === undefined) continue
			const eq = pair.indexOf("=")
			if (eq <= 0) continue
			this.jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
		}
	}
	header(): Record<string, string> {
		if (this.jar.size === 0) return {}
		return { cookie: [...this.jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ") }
	}
}

async function post(app: (request: Request) => Promise<Response>, path: string, body: unknown, jar: Jar): Promise<Response> {
	const response = await app(
		new Request(`http://kwiva.test${path}`, {
			method: "POST",
			headers: { "content-type": "application/json", ...jar.header() },
			body: JSON.stringify(body),
		}),
	)
	jar.capture(response)
	return response
}

describe("Wave C tenancy", () => {
	test("resolves the tenant from a header (configurable)", async () => {
		const auth = defineAuth()
		const resolver = tenantResolver(auth, { mode: "header", headerName: "x-tenant" })
		const ctx = {
			request: new Request("http://kwiva.test/", { headers: { "x-tenant": "acme" } }),
			path: "/",
			headers: { "x-tenant": "acme" },
		} as unknown as RequestContext
		expect(await resolver(ctx)).toEqual({ tenant: { id: "acme" }, tenantId: "acme" })
	})

	test("resolves the tenant from the session's active organization", async () => {
		const auth = defineAuth({ organizations: true })
		const jar = new Jar()
		const app = compose({
			auth,
			controllers: [
				defineController("who", (c) => ({
					index: c.get("/", (ctx) => ({ tenant: ctx.tenant ?? null })),
				})),
			],
			resolve: [tenantResolver(auth, { mode: "org" })],
		})

		// sign up (creates the user + session cookie)
		const signUp = await post(
			app,
			"/api/auth/sign-up/email",
			{ email: "owner@acme.dev", password: "password123", name: "Owner" },
			jar,
		)
		expect(signUp.status).toBe(200)

		// create + activate an organization (tenant)
		const created = await post(app, "/api/auth/organization/create", { name: "Acme", slug: "acme" }, jar)
		expect(created.status).toBe(200)
		const org = (await created.json()) as { id?: string }
		expect(org.id).toBeTruthy()

		const activated = await post(
			app,
			"/api/auth/organization/set-active",
			{ organizationId: org.id },
			jar,
		)
		expect(activated.status).toBe(200)

		// the resolved request context now carries the tenant
		const who = await app(new Request("http://kwiva.test/who", { headers: jar.header() }))
		const body = (await who.json()) as { tenant?: { id?: string; slug?: string } | null }
		expect(body.tenant?.id).toBe(org.id)
	})

	test("mode 'none' resolves no tenant", async () => {
		const auth = defineAuth()
		const resolver = tenantResolver(auth, { mode: "none" })
		const ctx = { request: new Request("http://kwiva.test/"), path: "/", headers: {} } as unknown as RequestContext
		expect(await resolver(ctx)).toEqual({})
	})
})
