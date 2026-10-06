// Type-level test: the Eloquent-parity `defineModel` surface exposes the
// expected, fully-inferred shapes for rows, inputs, query builder, model
// statics, scopes, and entity instance methods.
import { expectTypeOf, test } from "bun:test";

import { defineModel } from "../../model/define-model";
import type {
  ModelFields,
  ModelInput,
  ModelRow,
} from "../../model/define-model";
import type { FieldsApi } from "../../model/fields";

const postFields = (f: FieldsApi) => ({
  id: f.id(),
  title: f.string(),
  views: f.integer().default(0),
  published: f.boolean().default(false),
  author: f.belongsTo("user").optional(),
  comments: f.hasMany("comment"),
});

type PostRow = ModelRow<typeof Post>;
type PostInput = ModelInput<typeof Post>;
type PostInstance = Awaited<ReturnType<typeof Post.firstOrFail>>;

const Post = defineModel(postFields, {
  timestamps: true,
  softDelete: true,
  scopes: {
    published: (q) => q.where((f) => f.published, true),
  },
});

test("rows infer scalar fields, FK aliases, and system columns", () => {
  // Each key present with its hydrated type (PostRow also carries instance
  // methods, so exact-union checks do not apply — presence + value types do).
  expectTypeOf<PostRow["id"]>().toEqualTypeOf<string>();
  expectTypeOf<PostRow["title"]>().toEqualTypeOf<string>();
  expectTypeOf<PostRow["views"]>().toEqualTypeOf<number>();
  expectTypeOf<PostRow["published"]>().toEqualTypeOf<boolean>();
  expectTypeOf<PostRow["authorId"]>().toEqualTypeOf<string | undefined>();
  expectTypeOf<PostRow["createdAt"]>().toEqualTypeOf<Date>();
  expectTypeOf<PostRow["updatedAt"]>().toEqualTypeOf<Date>();
  expectTypeOf<PostRow["deletedAt"]>().toEqualTypeOf<Date | undefined>();
});

test("create input makes defaults/optionals/PK optional", () => {
  expectTypeOf<PostInput["title"]>().toEqualTypeOf<string>();
  expectTypeOf<PostInput["id"]>().toEqualTypeOf<string | undefined>();
  expectTypeOf<PostInput["views"]>().toEqualTypeOf<number | undefined>();
  expectTypeOf<PostInput["published"]>().toEqualTypeOf<boolean | undefined>();
});

test("query builder chains and returns instances", () => {
  const chained = Post.where((f) => f.views, ">", 1)
    .orWhere((f) => f.published, true)
    .whereIn((f) => f.id, ["a"])
    .whereNotNull((f) => f.title)
    .whereBetween((f) => f.views, [1, 10])
    .orderBy((f) => f.views, "desc")
    .limit(5)
    .offset(0)
    .with(
      (f) => f.author,
      (f) => f.comments
    );
  type ChainedRows = Awaited<ReturnType<typeof chained.get>>;
  expectTypeOf<ChainedRows>().toEqualTypeOf<PostInstance[]>();
});

test("terminals have the expected result types", () => {
  expectTypeOf<
    Awaited<ReturnType<typeof Post.count>>
  >().toEqualTypeOf<number>();
  expectTypeOf<
    Awaited<ReturnType<typeof Post.exists>>
  >().toEqualTypeOf<boolean>();
  expectTypeOf(Post.pluck).toBeFunction();
});

test("model statics infer rows", () => {
  expectTypeOf<
    Awaited<ReturnType<typeof Post.findOrFail>>
  >().toEqualTypeOf<PostInstance>();
  expectTypeOf<
    Awaited<ReturnType<typeof Post.find>>
  >().toEqualTypeOf<PostInstance | null>();
});

test("scopes are typed statics returning builders", () => {
  expectTypeOf(Post.published).toBeFunction();
});

test("entity instance methods are present on rows", () => {
  expectTypeOf<PostInstance["isDirty"]>().toBeFunction();
  expectTypeOf<PostInstance["getOriginal"]>().toBeFunction();
  expectTypeOf<PostInstance["toJSON"]>().toBeFunction();
  expectTypeOf<PostInstance["save"]>().toBeFunction();
  expectTypeOf<PostInstance["author"]>().toEqualTypeOf<{
    load(): Promise<unknown>;
  }>();
});
