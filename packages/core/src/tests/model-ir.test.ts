// Additive-only IR gate (ADR-0009, 10-database.md#model-ir-and-additive-only-rule).
//
// A compiled Eloquent-style model IR is snapshotted. If the frozen shape
// changes — a key is renamed or removed, a required field disappears — the
// snapshot fails loudly. Adding keys is additive and updates the snapshot.
//
// This is a runtime mirror of the type-level contract: it cannot verify the
// types themselves, but it locks the serialized shape consumers build against.

import { describe, expect, test } from "bun:test";

import { MODEL_IR_VERSION, toSnakeCase } from "../index";
import type { ModelDefinition } from "../index";

const posts: ModelDefinition = {
  irVersion: MODEL_IR_VERSION,
  fields: {
    id: {
      name: "id",
      column: "id",
      kind: "id",
      nullable: false,
      hasDefault: false,
      unique: true,
      indexed: true,
      primaryKey: true,
    },
    title: {
      name: "title",
      column: "title",
      kind: "string",
      nullable: false,
      hasDefault: false,
      unique: true,
      indexed: false,
      primaryKey: false,
    },
    slug: {
      name: "slug",
      column: "slug",
      kind: "string",
      nullable: true,
      hasDefault: false,
      unique: true,
      indexed: false,
      primaryKey: false,
    },
    body: {
      name: "body",
      column: "body",
      kind: "text",
      nullable: true,
      hasDefault: false,
      unique: false,
      indexed: false,
      primaryKey: false,
    },
    publishedAt: {
      name: "publishedAt",
      column: "published_at",
      kind: "dateTime",
      nullable: true,
      hasDefault: false,
      unique: false,
      indexed: false,
      primaryKey: false,
    },
    views: {
      name: "views",
      column: "views",
      kind: "integer",
      nullable: false,
      hasDefault: true,
      default: 0,
      unique: false,
      indexed: false,
      primaryKey: false,
    },
    status: {
      name: "status",
      column: "status",
      kind: "enum",
      nullable: false,
      hasDefault: false,
      unique: false,
      indexed: false,
      primaryKey: false,
      enumValues: ["draft", "published"],
    },
    meta: {
      name: "meta",
      column: "meta",
      kind: "json",
      nullable: true,
      hasDefault: false,
      unique: false,
      indexed: false,
      primaryKey: false,
    },
    embedding: {
      name: "embedding",
      column: "embedding",
      kind: "vector",
      dimensions: 3,
      nullable: true,
      hasDefault: false,
      unique: false,
      indexed: false,
      primaryKey: false,
    },
  },
  relations: {
    author: {
      name: "author",
      type: "belongsTo",
      target: "user",
      nullable: true,
      foreignKey: "author_id",
      onDelete: "setNull",
    },
    profile: {
      name: "profile",
      type: "hasOne",
      target: "user_profile",
      nullable: false,
    },
    comments: {
      name: "comments",
      type: "hasMany",
      target: "comment",
      nullable: false,
    },
    tags: {
      name: "tags",
      type: "manyToMany",
      target: "tag",
      nullable: false,
      through: "post_tags",
    },
  },
  indexes: [
    {
      columns: ["author", "title"],
      unique: false,
      name: "posts_author_title_idx",
    },
    { columns: ["author", "slug"], unique: true },
  ],
  options: {
    timestamps: true,
    softDelete: true,
    audit: false,
    tenantField: "tenant_id",
    permission: "posts",
    fillable: [
      "title",
      "slug",
      "body",
      "publishedAt",
      "views",
      "status",
      "meta",
    ],
    guarded: [],
    hidden: ["meta"],
    visible: [],
    appends: ["isPublished"],
    computed: ["isPublished"],
    uniques: [["author", "slug"]],
    routes: true,
    primaryKey: "id",
    rest: {
      allowedFilters: ["status", "author.name"],
      allowedSorts: ["publishedAt"],
      allowedIncludes: ["author", "comments"],
      allowedFields: ["id", "title", "status"],
      maxPerPage: 50,
    },
  },
  hooks: [
    { name: "beforeCreate" },
    { name: "beforeSave" },
    { name: "afterSave" },
    { name: "beforeDelete" },
    { name: "beforeRestore" },
    { name: "afterFind" },
  ],
  scopes: [{ name: "published" }, { name: "recent" }, { name: "unpublished" }],
};

describe("model IR (frozen additive-only contract)", () => {
  test("snapshots the compiled Eloquent-style IR shape", () => {
    expect(posts).toMatchSnapshot();
  });

  test("is versioned", () => {
    expect(posts.irVersion).toBe(MODEL_IR_VERSION);
  });

  test("toSnakeCase maps camelCase fields to snake_case columns", () => {
    expect(toSnakeCase("publishedAt")).toBe("published_at");
    expect(toSnakeCase("authorId")).toBe("author_id");
    expect(toSnakeCase("tenantId")).toBe("tenant_id");
    expect(toSnakeCase("id")).toBe("id");
    expect(toSnakeCase("views")).toBe("views");
  });

  test("covers the documented relation kinds", () => {
    const kinds = new Set(Object.values(posts.relations).map((r) => r.type));
    expect(kinds.has("belongsTo")).toBe(true);
    expect(kinds.has("hasOne")).toBe(true);
    expect(kinds.has("hasMany")).toBe(true);
    expect(kinds.has("manyToMany")).toBe(true);
  });

  test("every field's column is the snake_case of its name", () => {
    for (const field of Object.values(posts.fields)) {
      expect(field.column).toBe(toSnakeCase(field.name));
    }
  });
});
