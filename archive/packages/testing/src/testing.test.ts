// Wave C — @kwiva/testing: factories, in-process client, withApp kernel boot.

import { beforeEach, describe, expect, test } from "bun:test"

import { defineModel, resetModels, syncModels } from "@kwiva/data"
import { compose, generateModelRoutes } from "@kwiva/http"

import { createTestClient, defineFactory, withApp } from "./index.js"

const Widget = defineModel("t_widget", (f) => ({
	id: f.id(),
	name: f.string(),
	qty: f.integer().default(0),
}))

beforeEach(() => {
	resetModels()
	syncModels()
})

describe("Wave C testing harness", () => {
	test("defineFactory builds + persists rows", async () => {
		const factory = defineFactory(Widget, (f) => ({ name: f.sentence(), qty: f.int(1, 9) }))
		const made = factory.make()
		expect(typeof made.name).toBe("string")

		const created = await factory.count(3).create()
		expect(created).toHaveLength(3)
		expect(await Widget.query().count()).toBe(3)
	})

	test("createTestClient talks to a composed handler in-process", async () => {
		const handler = compose({ routes: generateModelRoutes([Widget]) })
		const client = createTestClient(handler, { models: { t_widget: Widget } }) as unknown as {
			t_widget: {
				create(body: unknown): Promise<{ data?: { name?: string }; error?: unknown }>
				list(): Promise<{ data?: { total?: number } }>
			}
		}

		const created = await client.t_widget.create({ name: "a" })
		expect(created.error).toBeUndefined()
		expect(created.data?.name).toBe("a")
		expect((await client.t_widget.list()).data?.total).toBe(1)
	})

	test("withApp boots the kernel and returns an in-process client", async () => {
		await withApp(
			async ({ client }) => {
				const typed = client as unknown as {
					t_widget: {
						create(body: unknown): Promise<{ error?: unknown }>
						list(): Promise<{ data?: { total?: number } }>
					}
				}
				const created = await typed.t_widget.create({ name: "boot" })
				expect(created.error).toBeUndefined()
				expect((await typed.t_widget.list()).data?.total).toBe(1)
			},
			{ options: { models: [Widget] } },
		)
	})
})
