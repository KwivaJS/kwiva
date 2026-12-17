// Field refs: declared field names (and FK aliases) translate through the
// binding; unknown strings stay raw columns. Column maps are cached per IR.

import { describe, expect, test } from "bun:test";

import type { BoundModel } from "../model/define-model";
import { fieldKey, tableColumns } from "./naming";

const bound = {
  ir: {
    fields: {
      publishedAt: {
        name: "publishedAt",
        column: "published_at",
        kind: "dateTime",
      },
    },
    relations: {
      author: { name: "author", type: "belongsTo", target: "User" },
    },
  },
} as unknown as BoundModel;

describe("fieldKey", () => {
  test("translates declared field names", () => {
    expect(fieldKey(bound, "publishedAt")).toEqual({
      key: "publishedAt",
      raw: false,
    });
  });

  test("keeps unknown strings raw", () => {
    expect(fieldKey(bound, "published_at")).toEqual({
      key: "published_at",
      raw: true,
    });
  });

  test("treats belongsTo FK aliases as fields", () => {
    expect(fieldKey(bound, "authorId")).toEqual({
      key: "authorId",
      raw: false,
    });
  });
});

describe("tableColumns", () => {
  test("caches per IR and includes FK aliases", () => {
    const first = tableColumns(bound.ir);
    const second = tableColumns(bound.ir);
    expect(first).toBe(second);
    expect(first.byField.get("authorId")).toBe("author_id");
    expect(first.byColumn.get("author_id")).toBe("authorId");
  });
});
