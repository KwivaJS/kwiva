// Shared fixtures: User / Post / Comment / Tag with relations, scopes,
// hooks, timestamps, and soft deletes (mirrors 10-database.md examples).

import { defineModel } from "../../model/define-model";

export const User = defineModel(
  (f) => ({
    id: f.id(),
    name: f.string(),
    email: f.string().unique(),
    posts: f.hasMany("post"),
  }),
  { timestamps: true }
);

export const Post = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    slug: f.string().optional().unique(),
    body: f.text().optional(),
    done: f.boolean().default(false),
    published: f.boolean().default(false),
    views: f.integer().default(0),
    publishedAt: f.dateTime().optional(),
    status: f.enum("draft", "published").default("draft"),
    meta: f.json().optional(),
    author: f.belongsTo("user").optional(),
    comments: f.hasMany("comment"),
    tags: f.manyToMany("tag"),
  }),
  {
    timestamps: true,
    softDelete: true,
    scopes: {
      published: (q) => q.where((f) => f.published, true),
      recent: (q) => q.orderBy((f) => f.publishedAt, "desc"),
    },
  }
);

export const Comment = defineModel(
  (f) => ({
    id: f.id(),
    body: f.text(),
    post: f.belongsTo("post"),
  }),
  { timestamps: true }
);

export const Tag = defineModel(
  (f) => ({
    id: f.id(),
    name: f.string().unique(),
    posts: f.manyToMany("post"),
  }),
  { timestamps: true }
);

export const ALL_FIXTURES = [
  { name: "User", model: User },
  { name: "Post", model: Post },
  { name: "Comment", model: Comment },
  { name: "Tag", model: Tag },
] as const;
