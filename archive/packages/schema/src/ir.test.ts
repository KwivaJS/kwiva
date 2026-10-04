import { describe, expect, test } from "bun:test"

import { compileModel, resolveModelIR } from "./ir.js"
import type { ModelLike } from "./relations.js"

describe("model IR compiler", () => {
	test("compiles the documented `posts` example field-for-field", () => {
		const user: ModelLike = { name: "users" }
		const comment: ModelLike = { name: "comments" }
		const coverImage: ModelLike = { name: "cover_images" }
		const tag: ModelLike = { name: "tags" }
		const postTag: ModelLike = { name: "post_tags" }

		const compiled = compileModel(
			"posts",
			(f) => ({
				id: f.id(),
				title: f.string().validation((s) => s.min(1).max(200)),
				body: f.text().optional(),
				views: f.integer().default(0),
				score: f.float().optional(),
				isPinned: f.boolean().default(false).indexed(),
				status: f.enum("draft", "published", "archived").default("draft").indexed(),
				publishedAt: f.timestamp().optional(),
				metadata: f.json<{ readingTime: number }>().optional(),
				author: f.belongsTo(() => user),
				comments: f.hasMany(() => comment),
				coverImage: f.hasOne(() => coverImage),
				tags: f.belongsToMany(() => tag, () => postTag),
			}),
			{
				timestamps: true,
				softDelete: true,
				audit: true,
				tenantField: "tenantId",
				permission: "posts",
				uniques: [["authorId", "title"]],
				indexes: [{ columns: ["status", "publishedAt"] }],
				hooks: { onCreating: (row) => void row },
				computed: { excerpt: (row) => String(row.body ?? "").slice(0, 140) },
			},
		)

		const registry = new Map<string, ModelLike>([
			[user.name, user],
			[comment.name, comment],
			[coverImage.name, coverImage],
			[tag.name, tag],
			[postTag.name, postTag],
		])
		const ir = resolveModelIR(compiled, registry)

		expect(ir.irVersion).toBe(1)
		expect(ir.name).toBe("posts")

		expect(ir.fields.map((x) => x.name)).toEqual([
			"id",
			"title",
			"body",
			"views",
			"score",
			"isPinned",
			"status",
			"publishedAt",
			"metadata",
		])

		const id = ir.fields.find((x) => x.name === "id")!
		expect(id).toMatchObject({ kind: "uuid", primaryKey: true, optional: false })

		const title = ir.fields.find((x) => x.name === "title")!
		expect(title.hasValidation).toBe(true)
		expect(title.constraints).toEqual({ minLength: 1, maxLength: 200 })

		const body = ir.fields.find((x) => x.name === "body")!
		expect(body).toMatchObject({ kind: "text", optional: true })

		const views = ir.fields.find((x) => x.name === "views")!
		expect(views).toMatchObject({ kind: "integer", hasDefault: true, default: 0 })

		const isPinned = ir.fields.find((x) => x.name === "isPinned")!
		expect(isPinned).toMatchObject({ kind: "boolean", indexed: true, default: false })

		const status = ir.fields.find((x) => x.name === "status")!
		expect(status.enumValues).toEqual(["draft", "published", "archived"])
		expect(status).toMatchObject({ kind: "enum", indexed: true, default: "draft" })

		expect(ir.relations).toEqual([
			{ name: "author", kind: "belongsTo", target: "users" },
			{ name: "comments", kind: "hasMany", target: "comments" },
			{ name: "coverImage", kind: "hasOne", target: "cover_images" },
			{ name: "tags", kind: "belongsToMany", target: "tags", through: "post_tags" },
		])

		expect(ir.options).toMatchObject({
			timestamps: true,
			softDelete: true,
			audit: true,
			tenantField: "tenantId",
			permission: "posts",
			routes: true,
			uniques: [["authorId", "title"]],
			indexes: [{ columns: ["status", "publishedAt"] }],
			hasHooks: true,
			computed: ["excerpt"],
		})

		// IR must be serializable.
		expect(() => JSON.stringify(ir)).not.toThrow()
	})

	test("defaults normalize when no options are provided", () => {
		const ir = resolveModelIR(
			compileModel("todos", (f) => ({ id: f.id(), title: f.string() })),
			new Map([["todos", { name: "todos" }]]),
		)
		expect(ir.options).toEqual({
			timestamps: false,
			softDelete: false,
			audit: false,
			routes: true,
			uniques: [],
			indexes: [],
			hasHooks: false,
			computed: [],
			hidden: [],
			visible: [],
			appends: [],
		})
	})

	test("lazy relation thunks are not invoked at compile time (circular refs are safe)", () => {
		// Both models reference each other. `postModel`/`userModel` are declared
		// *after* compileModel, so any eager thunk invocation would throw (TDZ).
		const userCompiled = compileModel("users", (f) => ({
			id: f.id(),
			posts: f.hasMany(() => postModel),
		}))
		const postCompiled = compileModel("posts", (f) => ({
			id: f.id(),
			author: f.belongsTo(() => userModel),
		}))

		const userModel: ModelLike = { name: "users" }
		const postModel: ModelLike = { name: "posts" }
		const registry = new Map<string, ModelLike>([
			["users", userModel],
			["posts", postModel],
		])

		const userIR = resolveModelIR(userCompiled, registry)
		const postIR = resolveModelIR(postCompiled, registry)

		expect(userIR.relations).toEqual([{ name: "posts", kind: "hasMany", target: "posts" }])
		expect(postIR.relations).toEqual([{ name: "author", kind: "belongsTo", target: "users" }])
	})

	test("resolveModelIR rejects relations to unknown models", () => {
		const compiled = compileModel("posts", (f) => ({
			id: f.id(),
			author: f.belongsTo(() => ({ name: "users" })),
		}))
		expect(() => resolveModelIR(compiled, new Map())).toThrow(/unknown model "users"/)
	})
})
