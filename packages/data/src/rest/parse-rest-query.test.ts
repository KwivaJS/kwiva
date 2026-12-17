// REST query parser regressions: field→column resolution, comparison
// operators, grouped multi-values, relation-target validation, select spread.

import { describe, expect, test } from "bun:test";

import { parseRestQuery, type RestQueryOptions } from "./parse-rest-query";

const options: RestQueryOptions = {
  fields: new Set([
    "id",
    "title",
    "publishedAt",
    "published_at",
    "status",
    "views",
  ]),
  fieldMap: { published_at: "publishedAt" },
  relations: new Set(["author"]),
  relationFields: {
    author: {
      fields: new Set(["id", "name", "email"]),
      fieldMap: { email_address: "email" },
    },
  },
};

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

interface IssueError {
  code?: string;
  fields?: Record<string, unknown>;
}

function errorOf(fn: () => unknown): IssueError {
  try {
    fn();
  } catch (error) {
    return error as IssueError;
  }
  return {};
}

const restricted: RestQueryOptions = {
  ...options,
  relations: new Set(["author", "comments"]),
  allowedFilters: new Set(["status", "author.email"]),
  allowedSorts: new Set(["publishedAt"]),
  allowedIncludes: new Set(["author"]),
  allowedFields: new Set(["id", "title"]),
  maxPerPage: 5,
};

describe("parseRestQuery field resolution", () => {
  test("resolves a camelCase field and its column spelling to one field", () => {
    const byName = parseRestQuery(
      { "filter.publishedAt": "2024-01-01" },
      options
    );
    const byColumn = parseRestQuery(
      { "filter.published_at": "2024-01-01" },
      options
    );
    expect(byName.conditions[0]).toEqual({
      field: "publishedAt",
      operator: "eq",
      value: "2024-01-01",
    });
    expect(byColumn.conditions[0]).toEqual(byName.conditions[0]);
  });

  test("resolves sort field names and rejects unknown ones", () => {
    expect(parseRestQuery({ sort: "-published_at" }, options).sorts[0]).toEqual(
      { field: "publishedAt", direction: "desc" }
    );
    expect(codeOf(() => parseRestQuery({ sort: "nope" }, options))).toBe(
      "VALIDATION"
    );
  });

  test("rejects an unknown filter field with a VALIDATION error", () => {
    expect(codeOf(() => parseRestQuery({ "filter.nope": "1" }, options))).toBe(
      "VALIDATION"
    );
  });
});

describe("parseRestQuery operators and values", () => {
  test("keeps gte/lte/gt/lt/ne as comparison operators", () => {
    const plan = parseRestQuery(
      {
        "filter.views[gte]": "10",
        "filter.views[lte]": "20",
        "filter.views[gt]": "5",
        "filter.views[lt]": "30",
        "filter.status[ne]": "draft",
      },
      options
    );
    expect(plan.conditions.map((c) => c.operator)).toEqual([
      "gte",
      "lte",
      "gt",
      "lt",
      "ne",
    ]);
    expect(plan.conditions[0]?.value).toBe(10);
  });

  test("splits comma-separated equality values into one list", () => {
    const plan = parseRestQuery(
      { "filter.status": "draft,published" },
      options
    );
    expect(plan.conditions).toEqual([
      { field: "status", operator: "eq", value: ["draft", "published"] },
    ]);
  });

  test("keeps other filters beside a multi-value filter", () => {
    const plan = parseRestQuery(
      { "filter.status": "draft,published", "filter.views": "3" },
      options
    );
    expect(plan.conditions.map((c) => c.field)).toEqual(["status", "views"]);
  });
});

describe("parseRestQuery relations", () => {
  test("validates a relation child field against the target model", () => {
    const plan = parseRestQuery({ "filter.author.email": "a@b.c" }, options);
    expect(plan.relationConditions[0]).toMatchObject({
      relation: "author",
      field: "email",
    });
  });

  test("maps a relation child column spelling to its field", () => {
    const plan = parseRestQuery(
      { "filter.author.email_address": "a@b.c" },
      options
    );
    expect(plan.relationConditions[0]?.field).toBe("email");
  });

  test("rejects a parent field used under a relation", () => {
    expect(
      codeOf(() => parseRestQuery({ "filter.author.title": "x" }, options))
    ).toBe("VALIDATION");
  });
});

describe("parseRestQuery selects", () => {
  test("collects each selected field for `fields` and `select`", () => {
    expect(parseRestQuery({ fields: "id,title" }, options).selects).toEqual([
      "id",
      "title",
    ]);
    expect(parseRestQuery({ select: "id,title" }, options).selects).toEqual([
      "id",
      "title",
    ]);
  });
});

describe("parseRestQuery allowlists", () => {
  test("accepts allowed filters and rejects denied ones with field issues", () => {
    expect(
      parseRestQuery({ "filter.status": "draft" }, restricted).conditions
    ).toHaveLength(1);
    const denied = errorOf(() =>
      parseRestQuery({ "filter.views": "1" }, restricted)
    );
    expect(denied.code).toBe("VALIDATION");
    expect(denied.fields).toEqual({
      "filter.views": ["filter.views is not allowed"],
    });
  });

  test("gates relation filters by their dotted path", () => {
    expect(
      parseRestQuery({ "filter.author.email": "a@b.c" }, restricted)
        .relationConditions
    ).toHaveLength(1);
    expect(
      codeOf(() => parseRestQuery({ "filter.author.name": "Ada" }, restricted))
    ).toBe("VALIDATION");
  });

  test("accepts allowed sorts and rejects denied ones", () => {
    expect(parseRestQuery({ sort: "-publishedAt" }, restricted).sorts).toEqual([
      { field: "publishedAt", direction: "desc" },
    ]);
    const denied = errorOf(() => parseRestQuery({ sort: "views" }, restricted));
    expect(denied.code).toBe("VALIDATION");
    expect(Object.keys(denied.fields ?? {})).toContain("sort.views");
  });

  test("accepts allowed includes and rejects other declared relations", () => {
    expect(parseRestQuery({ include: "author" }, restricted).includes).toEqual([
      "author",
    ]);
    expect(
      codeOf(() => parseRestQuery({ include: "comments" }, restricted))
    ).toBe("VALIDATION");
  });

  test("accepts allowed field selects and rejects denied fields", () => {
    expect(parseRestQuery({ fields: "id,title" }, restricted).selects).toEqual([
      "id",
      "title",
    ]);
    const denied = errorOf(() =>
      parseRestQuery({ select: "views" }, restricted)
    );
    expect(denied.code).toBe("VALIDATION");
    expect(Object.keys(denied.fields ?? {})).toContain("select.views");
  });

  test("clamps perPage to the configured maxPerPage", () => {
    expect(parseRestQuery({ perPage: "50" }, restricted).perPage).toBe(5);
    expect(parseRestQuery({ perPage: "2" }, restricted).perPage).toBe(2);
    expect(parseRestQuery({}, restricted).perPage).toBe(5);
  });

  test("an empty allowlist permits nothing", () => {
    expect(
      codeOf(() =>
        parseRestQuery(
          { "filter.status": "draft" },
          { ...options, allowedFilters: new Set() }
        )
      )
    ).toBe("VALIDATION");
  });

  test("rejects injection-shaped field, sort, relation and select names", () => {
    const attempts: Array<Record<string, string>> = [
      { "filter.status; DROP TABLE posts": "1" },
      { "filter.status[eq]": "1" },
      { sort: "title desc" },
      { "filter.author.email;--": "x" },
      { include: "author;--" },
      { fields: "id); DROP" },
    ];
    for (const query of attempts) {
      expect(codeOf(() => parseRestQuery(query, restricted))).toBe(
        "VALIDATION"
      );
    }
  });
});
