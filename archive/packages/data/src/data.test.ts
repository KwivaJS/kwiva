import { beforeEach, describe, expect, test } from "bun:test"

import { db, resetModels } from "./index.js"
import { defineModel, ModelNotFoundError, type Model } from "./define-model.js"
import { UnknownFieldError, UnknownRelationError } from "./query-builder.js"
import type { Row } from "./query-builder.js"

const User = defineModel("users", (f) => ({
	id: f.id(),
	email: f.string().unique(),
	name: f.string().optional(),
}), { timestamps: true })

const Post = defineModel("posts", (f) => ({
	id: f.id(),
	title: f.string().validation((s) => s.min(1).max(200)),
	body: f.text().optional(),
	views: f.integer().default(0),
	status: f.enum("draft", "published").default("draft").indexed(),
	author: f.belongsTo(() => User),
	comments: f.hasMany(() => Comment),
	tags: f.belongsToMany(() => Tag, () => PostTag),
}), { timestamps: true, softDelete: true })

const Comment: Model = defineModel("comments", (f) => ({
	id: f.id(),
	body: f.text(),
	post: f.belongsTo(() => Post),
}), { timestamps: true })

const Tag = defineModel("tags", (f) => ({
	id: f.id(),
	name: f.string().unique(),
}))

const PostTag: Model = defineModel("post_tags", (f) => ({
	id: f.id(),
	post: f.belongsTo(() => Post),
	tag: f.belongsTo(() => Tag),
}))

const Widget = defineModel("widgets", (f) => ({
	id: f.id(),
	tenantId: f.string(),
	name: f.string(),
}), { tenantField: "tenantId" })

const Counter = defineModel("counters", (f) => ({
	id: f.id("autoincrement"),
	value: f.integer().default(0),
}))

const UlidRow = defineModel("ulid_rows", (f) => ({
	id: f.id("ulid"),
	label: f.string(),
}))

beforeEach(() => {
	resetModels()
})

describe("model CRUD + relations (docs/foundation/03 worked example)", () => {
	test("create → with(author) → update → soft-delete → restore round-trips", async () => {
		const user = await User.create({ email: "a@b.dev", name: "Ada" })
		const post = await Post.create({ title: "Hello", body: "world", authorId: user.id, views: 5 })

		expect(post.title).toBe("Hello")
		expect(post.views).toBe(5)
		expect(post.authorId).toBe(user.id)
		expect(post.status).toBe("draft")
		expect(post.createdAt).toBeInstanceOf(Date)

		const loaded = await Post.query().where("id", post.id).with("author").first()
		expect(loaded).not.toBeNull()
		expect((loaded!.author as { email: string }).email).toBe("a@b.dev")

		const updated = await post.update({ status: "published", views: 6 })
		expect(updated.status).toBe("published")
		expect(updated.views).toBe(6)

		// soft delete hides the row by default…
		await post.delete()
		expect(await Post.query().where("id", post.id).first()).toBeNull()
		expect(await Post.query().count()).toBe(0)
		// …but withTrashed sees it, and restore brings it back.
		const trashed = await Post.withTrashed().where("id", post.id).first()
		expect(trashed).not.toBeNull()
		await Post.restore(post.id)
		expect(await Post.query().where("id", post.id).first()).not.toBeNull()
	})

	test("hasMany + belongsToMany + withCount", async () => {
		const user = await User.create({ email: "u@b.dev" })
		const post = await Post.create({ title: "P", authorId: user.id })
		await Comment.create({ body: "c1", postId: post.id })
		await Comment.create({ body: "c2", postId: post.id })
		const tag = await Tag.create({ name: "news" })
		await PostTag.create({ postId: post.id, tagId: tag.id })

		const withComments = await Post.query().where("id", post.id).with("comments").first()
		expect((withComments!.comments as Row[]).length).toBe(2)

		const withTags = await Post.query().where("id", post.id).with("tags").first()
		expect((withTags!.tags as Row[])[0]!.name).toBe("news")

		const counted = await Post.query().where("id", post.id).withCount("comments").first()
		expect(counted!.commentsCount).toBe(2)
	})

	test("findOrFail throws ModelNotFoundError", async () => {
		await expect(Post.findOrFail("missing")).rejects.toBeInstanceOf(ModelNotFoundError)
	})

	test("autoincrement primary keys", async () => {
		const counter = await Counter.create({ value: 7 })
		expect(counter.id).toBe(1)
		const second = await Counter.create({})
		expect(second.id).toBe(2)
		expect(second.value).toBe(0)
	})

	test("ulid primary keys are Crockford base32", async () => {
		const row = await UlidRow.create({ label: "x" })
		expect(String(row.id)).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/)
	})
})

describe("query builder surface", () => {
	async function seed(): Promise<void> {
		const user = await User.create({ email: "seed@b.dev" })
		await Post.create({ title: "a", views: 10, status: "draft", authorId: user.id })
		await Post.create({ title: "b", views: 20, status: "published", authorId: user.id })
		await Post.create({ title: "c", views: 30, status: "published", authorId: user.id })
	}

	test("where / orderBy / limit / offset", async () => {
		await seed()
		const rows = await Post.query().where("views", ">", 10).orderBy({ views: "desc" }).limit(1).all()
		expect(rows.length).toBe(1)
		expect(rows[0]!.views).toBe(30)

		const offset = await Post.query().orderBy({ views: "asc" }).limit(1).offset(1).all()
		expect(offset[0]!.views).toBe(20)
	})

	test("where in / like / is null", async () => {
		await seed()
		const inRows = await Post.query().where("status", "in", ["draft"]).all()
		expect(inRows.length).toBe(1)
		const likeRows = await Post.query().where("title", "like", "a%").all()
		expect(likeRows.length).toBe(1)
		const nullRows = await Post.query().where("body", "is", null).all()
		expect(nullRows.length).toBe(3)
	})

	test("select projection", async () => {
		await seed()
		const rows = await Post.query().select("title").all()
		expect(Object.keys(rows[0]!)).toEqual(["title"])
	})

	test("aggregates: count/sum/avg/min/max", async () => {
		await seed()
		expect(await Post.query().count()).toBe(3)
		expect(await Post.query().sum("views")).toBe(60)
		expect(await Post.query().avg("views")).toBe(20)
		expect(await Post.query().min("views")).toBe(10)
		expect(await Post.query().max("views")).toBe(30)
	})

	test("groupBy", async () => {
		await seed()
		const rows = await Post.query().select("status").groupBy("status").all()
		expect(rows.length).toBe(2)
	})

	test("page returns pagination envelope", async () => {
		await seed()
		const page = await Post.query().orderBy({ views: "asc" }).page(2, 2)
		expect(page).toMatchObject({ total: 3, page: 2, lastPage: 2 })
		expect(page.data.length).toBe(1)
		expect(page.data[0]!.views).toBe(30)
	})

	test("join returns rows without error", async () => {
		await seed()
		const rows = await Post.query().join("author").all()
		expect(rows.length).toBe(3)
	})

	test("unknown fields and relations are rejected", async () => {
		expect(() => Post.query().where("nope", 1)).toThrow(UnknownFieldError)
		expect(() => Post.query().with("nope")).toThrow(UnknownRelationError)
		expect(() => Post.query().orderBy({ nope: "asc" })).toThrow(UnknownFieldError)
	})
})

describe("tenant scoping mechanism", () => {
	test("a manually-supplied wrong tenant id returns zero rows", async () => {
		await Widget.create({ name: "a" }, { tenantId: "t1" })
		await Widget.create({ name: "b" }, { tenantId: "t1" })
		await Widget.create({ name: "c" }, { tenantId: "t2" })

		const t1 = await Widget.query({ tenantId: "t1" }).all()
		expect(t1.length).toBe(2)
		const t2 = await Widget.query({ tenantId: "t2" }).all()
		expect(t2.length).toBe(1)
		const t3 = await Widget.query({ tenantId: "t3" }).all()
		expect(t3.length).toBe(0)
	})
})

describe("transactions", () => {
	test("commits on success and rolls back on throw", async () => {
		await db.transaction(async () => {
			await User.create({ email: "one@b.dev" })
		})
		expect(await User.query().count()).toBe(1)

		await expect(
			db.transaction(async () => {
				await User.create({ email: "two@b.dev" })
				throw new Error("boom")
			}),
		).rejects.toThrow("boom")
		expect(await User.query().count()).toBe(1)
	})

	test("nested transactions use savepoints", async () => {
		await db.transaction(async () => {
			await User.create({ email: "outer@b.dev" })
			await db.transaction(async () => {
				await User.create({ email: "inner@b.dev" })
			})
		})
		expect(await User.query().count()).toBe(2)

		await expect(
			db.transaction(async () => {
				await User.create({ email: "rolled@b.dev" })
				await db.transaction(async () => {
					throw new Error("inner boom")
				})
			}),
		).rejects.toThrow("inner boom")
		// outer transaction rolled back too
		expect(await User.query().count()).toBe(2)
	})
})

describe("raw escape hatch", () => {
	test("static string and parameterized tagged template both work", async () => {
		await User.create({ email: "raw@b.dev" })
		const staticRows = db.raw<{ n: number }>("select count(*) as n from users")
		expect(staticRows[0]!.n).toBe(1)

		const parameterized = db.raw<{ n: number }>`select count(*) as n from users where email = ${"raw@b.dev"}`
		expect(parameterized[0]!.n).toBe(1)
	})

	test("values are bound, never interpolated", async () => {
		await User.create({ email: "safe@b.dev" })
		const injection = db.raw<{ n: number }>`select count(*) as n from users where email = ${"x' OR '1'='1"}`
		expect(injection[0]!.n).toBe(0)
	})

	test("parameters require the tagged-template form", () => {
		expect(() =>
			(db.raw as unknown as (query: string, ...params: unknown[]) => unknown)("select ? as n", 1),
		).toThrow(/tagged-template/)
	})
})
