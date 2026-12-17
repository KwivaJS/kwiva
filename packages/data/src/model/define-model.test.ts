// defineModel unit tests — IR compilation without a database.

import { describe, expect, test } from "bun:test";

import { defineModel } from "./define-model";
import { bindModelName, resolveModel, resetRegistry } from "./register";
import { boundOf } from "./define-model";

describe("defineModel", () => {
  test("compiles fields to the frozen IR (camelCase → snake_case)", () => {
    const Post = defineModel((f) => ({
      id: f.id(),
      title: f.string(),
      publishedAt: f.dateTime().optional(),
      views: f.integer().default(0),
    }));
    expect(Post.ir.fields["title"]).toMatchObject({
      name: "title",
      column: "title",
      kind: "string",
    });
    expect(Post.ir.fields["publishedAt"]).toMatchObject({
      name: "publishedAt",
      column: "published_at",
      kind: "dateTime",
      nullable: true,
    });
    expect(Post.ir.fields["views"]).toMatchObject({
      kind: "integer",
      hasDefault: true,
      default: 0,
    });
    expect(Post.ir.fields["id"]?.primaryKey).toBe(true);
  });

  test("injects an implicit uuid PK when none is declared", () => {
    const Todo = defineModel((f) => ({ title: f.string() }));
    expect(Todo.ir.fields["id"]).toMatchObject({
      kind: "id",
      primaryKey: true,
    });
  });

  test("compiles relations with string targets (pivot resolves at registration)", () => {
    const Post = defineModel((f) => ({
      id: f.id(),
      author: f.belongsTo("user").optional(),
      comments: f.hasMany("comment"),
      tags: f.manyToMany("tag"),
    }));
    expect(Post.ir.relations["author"]).toMatchObject({
      type: "belongsTo",
      target: "user",
      nullable: true,
    });
    expect(Post.ir.relations["comments"]).toMatchObject({
      type: "hasMany",
      target: "comment",
    });
    expect(Post.ir.relations["tags"]).toMatchObject({
      type: "manyToMany",
      target: "tag",
    });
    expect(Post.ir.relations["tags"]?.through).toBeUndefined();
  });

  test("normalizes options (timestamps, softDelete, permission)", () => {
    const Post = defineModel((f) => ({ id: f.id() }), {
      timestamps: true,
      softDelete: true,
      permission: "posts",
    });
    expect(Post.ir.options).toMatchObject({
      timestamps: true,
      softDelete: true,
      permission: "posts",
      routes: true,
    });
    expect(Post.ir.fields["createdAt"]).toBeDefined();
    expect(Post.ir.fields["deletedAt"]).toMatchObject({ nullable: true });
  });

  test(".index()/.unique() append composite indexes", () => {
    const Post = defineModel((f) => ({ id: f.id(), title: f.string() }))
      .index(["title"])
      .unique(["title"]);
    expect(Post.ir.indexes).toContainEqual({
      columns: ["title"],
      unique: false,
    });
    expect(Post.ir.indexes).toContainEqual({
      columns: ["title"],
      unique: true,
    });
  });

  test(".hook() registers lifecycle hooks", () => {
    const Post = defineModel((f) => ({ id: f.id() })).hook(
      "beforeCreate",
      () => undefined
    );
    expect(Post.ir.hooks).toContainEqual({ name: "beforeCreate" });
  });

  test("enum values flow into the IR", () => {
    const Post = defineModel((f) => ({
      id: f.id(),
      status: f.enum("draft", "published"),
    }));
    expect(Post.ir.fields["status"]).toMatchObject({
      kind: "enum",
      enumValues: ["draft", "published"],
    });
  });

  test("vector fields carry dimensions into the IR (ADR-0144)", () => {
    const Doc = defineModel((f) => ({
      id: f.id(),
      embedding: f.vector({ dimensions: 1536 }).optional(),
    }));
    expect(Doc.ir.fields["embedding"]).toMatchObject({
      name: "embedding",
      column: "embedding",
      kind: "vector",
      dimensions: 1536,
      nullable: true,
    });
    expect(() =>
      defineModel((f) => ({ id: f.id(), bad: f.vector({ dimensions: 0 }) }))
    ).toThrow("positive integer");
  });

  test("registry binds const names (table derivation)", () => {
    resetRegistry();
    const BlogPost = defineModel((f) => ({ id: f.id() }));
    bindModelName("BlogPost", BlogPost);
    expect(boundOf(BlogPost)?.table).toBe("blog_posts");
    expect(resolveModel("blogpost")).toBe(BlogPost);
    resetRegistry();
  });

  test("explicit name binds at definition (programmatic models)", () => {
    resetRegistry();
    const Invoice = defineModel((f) => ({ id: f.id() }), { name: "Invoice" });
    expect(boundOf(Invoice)?.name).toBe("Invoice");
    expect(boundOf(Invoice)?.table).toBe("invoices");
    expect(resolveModel("Invoice")).toBe(Invoice);
    resetRegistry();
  });

  test("a second model cannot claim the same bound name", () => {
    resetRegistry();
    const First = defineModel((f) => ({ id: f.id() }), { name: "Ledger" });
    const Second = defineModel((f) => ({ id: f.id() }));
    expect(() => bindModelName("Ledger", Second)).toThrow(
      'model "Ledger" is already registered by another definition'
    );
    expect(resolveModel("Ledger")).toBe(First);
    resetRegistry();
  });
});
