/**
 * @module testing
 *
 * `@kwiva/testing` — the in-process test harness: `withApp` boots the real
 * kernel, `createTestClient` speaks to it in-process, and `defineFactory`
 * builds model rows with fake data. See docs/framework/engineering/02-testing.md.
 */

import { faker } from "@faker-js/faker"

import { createClient } from "@kwiva/client"
import {
	defineApp,
	type BootedApp,
	type ComposedApp,
	type DefineAppOptions,
	type FetchHandler,
	type KwivaApp,
} from "@kwiva/http"
import type { Model, Row } from "@kwiva/data"
import { models } from "@kwiva/data"

export { resetModels, syncModels } from "@kwiva/data"
export { models } from "@kwiva/data"

/** Options for `createTestClient`. */
export interface TestClientOptions {
	/** Override the model map (defaults to the global registry). */
	models?: Record<string, Model>
}

/**
 * Create a typed in-process client bound to a composed handler (no network).
 *
 * @param app - The composed handler (or a booted app exposing `.handler`).
 * @param options - Model-map override.
 * @returns A `@kwiva/client` instance.
 */
export function createTestClient(
	app: FetchHandler | ComposedApp | { handler: FetchHandler },
	options: TestClientOptions = {},
): ReturnType<typeof createClient> {
	const handler = typeof app === "function" ? app : app.handler
	const modelMap = options.models ?? (Object.fromEntries([...models()]) as Record<string, Model>)
	return createClient({ models: modelMap as never, handler })
}

/** The context passed to a `withApp` callback. */
export interface WithAppContext {
	/** The kernel that was booted. */
	app: KwivaApp
	/** The booted handle (models, config, stop). */
	booted: BootedApp
	/** The composed handler. */
	handler: FetchHandler
	/** An in-process typed client. */
	client: ReturnType<typeof createTestClient>
}

/** Options for `withApp`. */
export interface WithAppOptions {
	/** Working directory for config/model scan (default `process.cwd()`). */
	cwd?: string
	/** An existing kernel to boot (default: `defineApp(options)`). */
	app?: KwivaApp
	/** Extra `defineApp` options (models, controllers, middleware, …). */
	options?: DefineAppOptions
}

/**
 * Boot the real kernel (in-process, no network), run `fn`, then shut down.
 *
 * @param fn - The test body.
 * @param options - cwd / app / defineApp options.
 * @returns Whatever `fn` returns.
 */
export async function withApp<T>(
	fn: (ctx: WithAppContext) => T | Promise<T>,
	options: WithAppOptions = {},
): Promise<T> {
	const app = options.app ?? defineApp(options.options ?? {})
	const booted = await app.boot({ cwd: options.cwd ?? process.cwd(), listen: false })
	try {
		const modelList = options.options?.models
		const client =
			modelList === undefined
				? createTestClient(booted.handler)
				: createTestClient(booted.handler, {
						models: Object.fromEntries(modelList.map((model) => [model.name, model])),
					})
		return await fn({ app, booted, handler: booted.handler, client })
	} finally {
		await booted.stop()
	}
}

/** The generator helpers passed to a factory builder. */
export interface FactoryHelpers {
	/** Access the underlying Faker instance. */
	fake<T>(produce: (faker: typeof import("@faker-js/faker").faker) => T): T
	string(length?: number): string
	int(min?: number, max?: number): number
	boolean(): boolean
	date(): Date
	uuid(): string
	email(): string
	sentence(): string
	pick<T>(...values: T[]): T
}

/** A compiled factory for a model. */
export interface Factory<TModel extends Model> {
	/** Build a row object (not persisted). */
	make(overrides?: Row): Row
	/** Create + persist a row. */
	create(overrides?: Row): Promise<Row>
	/** Build/persist `n` rows. */
	count(n: number): { make(overrides?: Row): Row[]; create(overrides?: Row): Promise<Row[]> }
}

/**
 * Define a model factory.
 *
 * ```ts
 * const PostFactory = defineFactory(Post, (f) => ({
 *   title: f.sentence(),
 *   status: f.pick('draft', 'published'),
 * }))
 * await PostFactory.count(5).create()
 * ```
 *
 * @param model - The model to build rows for.
 * @param build - The row builder.
 * @returns A `Factory`.
 */
export function defineFactory<TModel extends Model>(
	model: TModel,
	build: (f: FactoryHelpers) => Row,
): Factory<TModel> {
	const helpers: FactoryHelpers = {
		fake: (produce) => produce(faker),
		string: (length = 12) => faker.string.alphanumeric(length),
		int: (min = 0, max = 1000) => faker.number.int({ min, max }),
		boolean: () => faker.datatype.boolean(),
		date: () => faker.date.recent(),
		uuid: () => faker.string.uuid(),
		email: () => faker.internet.email(),
		sentence: () => faker.lorem.sentence(),
		pick: (...values) => faker.helpers.arrayElement(values),
	}
	const make = (overrides: Row = {}): Row => ({ ...build(helpers), ...overrides })
	return {
		make,
		create: (overrides) => model.create(make(overrides)) as Promise<Row>,
		count: (n) => ({
			make: (overrides) => Array.from({ length: n }, () => make(overrides)),
			create: async (overrides) => {
				const rows: Row[] = []
				for (let index = 0; index < n; index++) rows.push((await model.create(make(overrides))) as Row)
				return rows
			},
		}),
	}
}
