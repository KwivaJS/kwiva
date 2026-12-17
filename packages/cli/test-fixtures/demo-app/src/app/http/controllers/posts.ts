// Fixture app for route-tree codegen tests (NOT shipped — outside src/).
import { defineContract, defineController, v } from "@kwivajs/http";

const PostView = v.object({
  id: v.string(),
  title: v.string(),
});

const ListPostsQuery = v.object({
  page: v.optional(v.number(), 1),
  q: v.optional(v.string()),
});

export const ListPosts = defineContract({
  request: { query: ListPostsQuery },
  response: { schema: v.array(PostView) },
});

export const ShowPost = defineContract({
  response: { schema: PostView },
});

export const CreatePost = defineContract({
  request: {
    body: v.object({
      title: v.pipe(v.string(), v.minLength(1)),
      tags: v.optional(v.array(v.string())),
    }),
  },
  response: {
    // Transform-tainted: codegen must emit `unknown` for this output.
    schema: v.pipe(
      PostView,
      v.transform((post) => ({ ...post, extra: true }))
    ),
  },
});

export const PostsController = defineController({
  prefix: "/posts",
  routes: (api) => {
    api.get("/", { contract: ListPosts, handler: () => [] });
    api.get("/:id", {
      contract: ShowPost,
      handler: (ctx) => ({ id: ctx.params.id, title: "t" }),
    });
    api.post("/", {
      contract: CreatePost,
      handler: () => ({ id: "1", title: "t" }),
    });
  },
});
