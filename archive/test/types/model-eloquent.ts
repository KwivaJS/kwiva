// Type-level test: the Eloquent-parity `defineModel` surface exposes the
// expected, fully-inferred shapes for the query builder, model statics, and
// entity instance methods.
import { expectTypeOf, test } from "bun:test"

import { defineModel, type InstanceRow, type Model, type Paginated } from "@kwiva/data"

const Post = defineModel("tposts", (f) => ({
	id: f.id(),
	title: f.string(),
	views: f.integer().default(0),
	published: f.boolean().default(false),
}), { timestamps: true, softDelete: true })

test("defineModel returns a typed Model", () => {
	expectTypeOf(Post).toEqualTypeOf<Model<{ id: string; title: string; views: number; published: boolean }>>()
})

test("query builder methods are chainable and return InstanceRow arrays", async () => {
	const rows = await Post.query()
		.where("views", ">", 1)
		.orWhere("published", true)
		.whereIn("id", ["a", "b"])
		.whereNotNull("title")
		.whereBetween("views", [1, 10])
		.orderBy({ views: "desc" })
		.latest()
		.distinct()
		.limit(5)
		.offset(0)
		.with("comments")
		.withCount("comments")
		.withExists("comments")
		.all()
	expectTypeOf(rows).toEqualTypeOf<InstanceRow[]>()
})

test("terminals have the expected result types", async () => {
	expectTypeOf(Post.query().count()).toEqualTypeOf<Promise<number>>()
	expectTypeOf(Post.query().exists()).toEqualTypeOf<Promise<boolean>>()
	expectTypeOf(Post.query().sole()).toEqualTypeOf<Promise<InstanceRow>>()
	expectTypeOf(Post.query().firstOrFail()).toEqualTypeOf<Promise<InstanceRow>>()
	expectTypeOf(Post.query().pluck("title")).toEqualTypeOf<Promise<unknown[]>>()
	expectTypeOf(Post.query().page(1, 20)).toEqualTypeOf<Promise<Paginated<InstanceRow>>>()
	expectTypeOf(Post.query().simplePaginate(1, 20)).resolves.toHaveProperty("hasMore")
	expectTypeOf(Post.query().cursorPaginate(20)).resolves.toHaveProperty("nextCursor")
})

test("model statics infer rows", async () => {
	expectTypeOf(Post.findOrFail("id")).toEqualTypeOf<Promise<InstanceRow>>()
	expectTypeOf(Post.find("id")).resolves.toEqualTypeOf<InstanceRow | null>()
	expectTypeOf(Post.firstOrCreate({ title: "x" })).toEqualTypeOf<Promise<InstanceRow>>()
	expectTypeOf(Post.updateOrCreate({ title: "x" }, { views: 1 })).toEqualTypeOf<Promise<InstanceRow>>()
	expectTypeOf(Post.findMany(["a"])).toEqualTypeOf<Promise<InstanceRow[]>>()
})

test("entity instance methods are present on rows", () => {
	const row = {} as InstanceRow
	expectTypeOf(row.isDirty).toBeFunction()
	expectTypeOf(row.getOriginal).toBeFunction()
	expectTypeOf(row.toJSON).toBeFunction()
	expectTypeOf(row.relation).toBeFunction()
	expectTypeOf(row.save()).toEqualTypeOf<Promise<InstanceRow>>()
})
