// Eloquent-parity regression suite — exercises the expanded query builder,
// model statics, entity instance surface, relation write handles, scopes,
// serialization, and collections. See docs/framework/foundation/03.

import { beforeEach, describe, expect, test } from "bun:test"

import { collect, db, resetModels, syncModels } from "./index.js"
import { defineModel, type Model } from "./define-model.js"
import type { InstanceRow, QueryBuilder } from "./query-builder.js"

const Author = defineModel("authors", (f) => ({
	id: f.id(),
	name: f.string(),
	email: f.string().unique(),
}), { timestamps: true })

const Article: Model = defineModel("articles", (f) => ({
	id: f.id(),
	title: f.string(),
	slug: f.string().optional(),
	status: f.enum("draft", "published", "archived").default("draft"),
	views: f.integer().default(0),
	baseline: f.integer().default(0),
	secret: f.text().optional(),
	author: f.belongsTo(() => Author),
	comments: f.hasMany(() => Note),
	labels: f.belongsToMany(() => Label, () => ArticleLabel),
}), {
	timestamps: true,
	softDelete: true,
	hidden: ["secret"],
	attributes: {
		slug: { get: (row) => String(row.title ?? "").toLowerCase().replace(/\s+/g, "-") },
	},
	scopes: {
		published: (query: unknown) => (query as QueryBuilder).where("status", "published"),
		withMinViews: (query: unknown, min: unknown) => (query as QueryBuilder).where("views", ">=", min),
	},
	hooks: {
		onSaving: (row) => {
			row.slug = String(row.title ?? "").toLowerCase().replace(/\s+/g, "-")
		},
	},
})

const Note: Model = defineModel("notes", (f) => ({
	id: f.id(),
	body: f.text(),
	likes: f.integer().default(0),
	article: f.belongsTo(() => Article),
}), { timestamps: true })

const Label = defineModel("labels", (f) => ({
	id: f.id(),
	name: f.string().unique(),
}))

const ArticleLabel: Model = defineModel("article_labels", (f) => ({
	id: f.id(),
	article: f.belongsTo(() => Article),
	label: f.belongsTo(() => Label),
}))

const Flagged: Model = defineModel("flagged", (f) => ({
	id: f.id(),
	name: f.string(),
	active: f.boolean().default(false),
}), { globalScopes: [(query: QueryBuilder) => void query.where("active", true)] })

beforeEach(() => {
	resetModels()
})

async function seedArticles(): Promise<{ authorId: string; ids: string[] }> {
	const author = await Author.create({ name: "Ada", email: "ada@kwiva.dev" })
	const a = await Article.create({ title: "Alpha", status: "draft", views: 10, baseline: 5, authorId: author.id, secret: "x" })
	const b = await Article.create({ title: "Beta", status: "published", views: 20, baseline: 5, authorId: author.id })
	const c = await Article.create({ title: "Gamma", status: "published", views: 30, baseline: 5, authorId: author.id })
	return { authorId: String(author.id), ids: [String(a.id), String(b.id), String(c.id)] }
}

describe("condition family", () => {
	test("orWhere, nested groups, whereIn, whereNull, whereBetween", async () => {
		const { ids } = await seedArticles()
		const orRows = await Article.query().where("status", "draft").orWhere("views", ">", 25).all()
		expect(orRows.length).toBe(2)

		const grouped = await Article.query()
			.where((q) => q.where("status", "draft").orWhere("views", ">", 25))
			.all()
		expect(grouped.length).toBe(2)

		const notIn = await Article.query().whereNotIn("status", ["published"]).all()
		expect(notIn.length).toBe(1)

		const nulls = await Article.query().whereNull("secret").all()
		expect(nulls.length).toBe(2)
		expect((await Article.query().whereNotNull("slug").all()).length).toBe(3)

		const between = await Article.query().whereBetween("views", [15, 25]).all()
		expect(between.map((r) => r.views)).toEqual([20])
		void ids
	})

	test("whereRaw, whereColumn, distinct, latest/oldest", async () => {
		await seedArticles()
		const raw = await Article.query().whereRaw`views > ${15}`.all()
		expect(raw.length).toBe(2)

		const column = await Article.query().whereColumn("views", ">", "baseline").all()
		expect(column.length).toBe(3)

		const ordered = await Article.query().orderBy({ views: "asc" }).reorder({ views: "desc" }).all()
		expect(ordered[0]!.views).toBe(30)

		const distinct = await Article.query().select("status").distinct().all()
		expect(distinct.length).toBe(2)
	})

	test("whereHas / whereDoesntHave use EXIST subqueries", async () => {
		const { ids } = await seedArticles()
		await Note.create({ body: "hi", articleId: ids[0]! })
		const withNotes = await Article.query().whereHas("comments").all()
		expect(withNotes.length).toBe(1)
		const without = await Article.query().whereDoesntHave("comments").all()
		expect(without.length).toBe(2)
	})
})

describe("query terminals", () => {
	test("exists / doesntExist / sole / firstOrFail", async () => {
		await seedArticles()
		expect(await Article.query().where("status", "draft").exists()).toBe(true)
		expect(await Article.query().where("status", "archived").doesntExist()).toBe(true)
		expect((await Article.query().where("views", 10).sole()).views).toBe(10)
		await expect(Article.query().where("status", "published").sole()).rejects.toThrow()
		await expect(Article.query().where("status", "archived").firstOrFail()).rejects.toThrow()
	})

	test("pluck / value / increments", async () => {
		const { ids } = await seedArticles()
		expect(await Article.query().orderBy({ views: "asc" }).pluck("title")).toEqual(["Alpha", "Beta", "Gamma"])
		expect(await Article.query().orderBy({ views: "asc" }).value("views")).toBe(10)
		const changed = await Article.query().where("id", ids[0]!).increment("views", 5)
		expect(changed).toBe(1)
		expect((await Article.find(ids[0]!))!.views).toBe(15)
		await Article.query().where("id", ids[0]!).decrement("views", 5)
		expect((await Article.find(ids[0]!))!.views).toBe(10)
	})

	test("withExists / withSum / withCount", async () => {
		const { ids } = await seedArticles()
		await Note.create({ body: "one", likes: 3, articleId: ids[0]! })
		await Note.create({ body: "two", likes: 4, articleId: ids[0]! })
		const row = await Article.query().where("id", ids[0]!).withCount("comments").withExists("comments").withSum("comments", "likes").first()
		expect(row!.commentsCount).toBe(2)
		expect(row!.commentsExists).toBe(1)
		expect(row!.commentsSum).toBe(7)
	})

	test("chunk / cursor iterate all rows", async () => {
		await seedArticles()
		const seen: number[] = []
		await Article.query().orderBy({ views: "asc" }).chunk(2, (rows) => {
			for (const row of rows) seen.push(row.views as number)
		})
		expect(seen).toEqual([10, 20, 30])

		const streamed: unknown[] = []
		for await (const row of Article.query().cursor(2)) streamed.push(row.id)
		expect(streamed.length).toBe(3)
	})

	test("simplePaginate / cursorPaginate", async () => {
		await seedArticles()
		const simple = await Article.query().orderBy({ views: "asc" }).simplePaginate(1, 2)
		expect(simple.hasMore).toBe(true)
		expect(simple.data.length).toBe(2)

		const firstPage = await Article.query().cursorPaginate(2)
		expect(firstPage.data.length).toBe(2)
		expect(firstPage.hasMore).toBe(true)
		expect(firstPage.nextCursor).not.toBeNull()
		const secondPage = await Article.query().cursorPaginate(2, firstPage.nextCursor!)
		expect(secondPage.data.length).toBe(1)
	})
})

describe("model statics", () => {
	test("findMany / findOr / firstOrCreate / updateOrCreate", async () => {
		const { ids } = await seedArticles()
		expect((await Article.findMany(ids)).length).toBe(3)
		expect(await Article.findOr("missing", null)).toBeNull()
		expect((await Article.findOr("missing", () => ({ fallback: true }))).fallback).toBe(true)

		const created = await Article.firstOrCreate({ title: "Delta" }, { status: "draft" })
		expect(created.title).toBe("Delta")
		expect((await Article.firstOrCreate({ title: "Delta" })).id).toBe(created.id)

		const updated = await Article.updateOrCreate({ title: "Delta" }, { status: "archived" })
		expect(updated.status).toBe("archived")
	})

	test("firstOrNew returns a detached row with save()", async () => {
		const fresh = await Article.firstOrNew({ title: "Fresh" })
		expect(typeof (fresh as { save?: unknown }).save).toBe("function")
		await (fresh as unknown as { save: () => Promise<unknown> }).save()
		expect((await Article.first({ title: "Fresh" }))!.title).toBe("Fresh")
	})

	test("destroy / forceDelete / onlyTrashed / restoreOrCreate", async () => {
		const { ids } = await seedArticles()
		expect(await Article.destroy(ids[2]!)).toBe(1)
		expect(await Article.query().count()).toBe(2)

		await Article.delete(ids[0]!)
		expect(await Article.onlyTrashed().count()).toBe(2)
		await Article.forceDelete(ids[0]!)
		expect(await Article.withTrashed().count()).toBe(2)

		const restored = await Article.restoreOrCreate("brand-new", { title: "Restored" })
		expect(restored.title).toBe("Restored")
	})
})

describe("entity instance surface", () => {
	test("fill / isDirty / getOriginal / save / refresh", async () => {
		const { ids } = await seedArticles()
		const row = await Article.findOrFail(ids[0]!)
		expect(row.isDirty()).toBe(false)
		row.fill({ title: "Renamed" })
		expect(row.isDirty(["title"])).toBe(true)
		expect(row.getOriginal("title")).toBe("Alpha")
		await row.save()
		const refreshed = await row.refresh()
		expect(refreshed.title).toBe("Renamed")
	})

	test("replicate strips identity + timestamps", async () => {
		const { ids } = await seedArticles()
		const row = await Article.findOrFail(ids[0]!)
		const copy = row.replicate()
		expect(copy.id).toBeUndefined()
		expect(copy.createdAt).toBeUndefined()
	})

	test("toJSON applies hidden + accessors", async () => {
		const { ids } = await seedArticles()
		const row = await Article.findOrFail(ids[0]!)
		const json = row.toJSON()
		expect(json.secret).toBeUndefined()
		expect(json.slug).toBe("alpha")
	})
})

describe("local + global scopes", () => {
	test("named scopes chain with arguments", async () => {
		await seedArticles()
		const published = await Article.query().scope("published").all()
		expect(published.length).toBe(2)
		const many = await Article.query().scope("withMinViews", 25).all()
		expect(many.length).toBe(1)
	})

	test("global scopes apply to every query", async () => {
		await Flagged.create({ name: "on", active: true })
		await Flagged.create({ name: "off", active: false })
		expect(await Flagged.query().count()).toBe(1)
		expect(await Flagged.withTrashed().count()).toBe(1)
	})
})

describe("relation write handles", () => {
	test("belongsTo associate/dissociate", async () => {
		const author = await Author.create({ name: "Grace", email: "grace@kwiva.dev" })
		const article = await Article.create({ title: "Solo" })
		const handle = article.relation("author")
		if (handle.kind !== "belongsTo") throw new Error("expected belongsTo")
		await handle.associate(author.id)
		expect((await Article.findOrFail(article.id)).authorId).toBe(author.id)
		await handle.dissociate()
		expect((await Article.findOrFail(article.id)).authorId).toBeNull()
	})

	test("hasMany create/createMany/save", async () => {
		const article = await Article.create({ title: "Thread" })
		const handle = article.relation("comments")
		if (handle.kind !== "hasMany") throw new Error("expected hasMany")
		await handle.create({ body: "first" })
		await handle.createMany([{ body: "second" }, { body: "third" }])
		const notes = await Note.query().where("articleId", article.id).all()
		expect(notes.length).toBe(3)
	})

	test("belongsToMany attach/sync/toggle/detach", async () => {
		const article = await Article.create({ title: "Tagged" })
		const news = await Label.create({ name: "news" })
		const tech = await Label.create({ name: "tech" })
		const handle = article.relation("labels")
		if (handle.kind !== "belongsToMany") throw new Error("expected belongsToMany")

		await handle.attach(news.id)
		expect((await handle.get()).length).toBe(1)
		await handle.sync([news.id, tech.id])
		expect((await handle.get()).length).toBe(2)
		await handle.toggle(news.id)
		expect((await handle.get()).length).toBe(1)
		await handle.detach()
		expect((await handle.get()).length).toBe(0)
	})
})

describe("serialization + collections", () => {
	test("serializeRows honours hidden/visible", async () => {
		const { ids } = await seedArticles()
		const rows = await Article.query().where("id", ids[0]!).all()
		const json = collect(rows).map((row) => row.toJSON() as Record<string, unknown>)
		expect(json[0]!.secret).toBeUndefined()
	})

	test("collection helpers", async () => {
		await seedArticles()
		const rows = await Article.query().all()
		const titles = collect(rows).pluck<string>("title").sortBy("title").toArray()
		expect(titles).toEqual(["Alpha", "Beta", "Gamma"])
		const byStatus = collect(rows).groupBy("status")
		expect(byStatus.published!.length).toBe(2)
		const keyed = collect(rows).keyBy("title")
		expect(keyed.Alpha!.views).toBe(10)
		expect(collect(rows).sum("views")).toBe(60)
	})
})

describe("hooks fire in order", () => {
	test("onSaving + onCreating + onCreated", async () => {
		const events: string[] = []
		const Tracked = defineModel("tracked", (f) => ({ id: f.id(), name: f.string() }), {
			hooks: {
				onSaving: () => void events.push("saving"),
				onCreating: () => void events.push("creating"),
				onCreated: () => void events.push("created"),
				onSaved: () => void events.push("saved"),
			},
		})
		syncModels()
		await Tracked.create({ name: "x" })
		expect(events).toEqual(["saving", "creating", "created", "saved"])
		void db
	})
})
