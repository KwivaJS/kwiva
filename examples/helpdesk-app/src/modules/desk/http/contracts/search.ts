import { defineContract, v } from "@kwivajs/http";

export const SearchHitViewSchema = v.object({
  id: v.string(),
  model: v.string(),
  score: v.number(),
  subject: v.string(),
  snippet: v.optional(v.string()),
});

const SearchQuery = v.object({
  q: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
  limit: v.optional(v.string()),
  cursor: v.optional(v.string()),
});

export const DeskSearch = defineContract({
  request: { query: SearchQuery },
  response: { schema: v.array(SearchHitViewSchema) },
});
