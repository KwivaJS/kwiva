import { defineMigration } from "@kwivajs/data";

/** Weighted FTS for comment bodies (federated with ticket search). */
export const addCommentSearch = defineMigration(
  "0005_add_comment_search",
  (db) => {
    db.searchable("comments", [{ field: "body", weight: "A" }], {
      language: "english",
    });
  },
  (db) => {
    db.dropColumn("comments", "search_vector");
  }
);
