// SSR route pipeline gate — envelope v2, status mapping, and early seed.

import { describe, expect, test } from "bun:test";

import {
  definePage,
  notFound,
  redirect,
} from "../../packages/ui/src/pages/define-page";
import { buildTree } from "../../packages/ui/src/routing";
import { renderRoute } from "../../packages/ui/src/render/route";
import type { HttpContext } from "../../packages/http/src/pipeline/context";

function ctx(url: string, accept = "application/json"): HttpContext {
  return {
    request: new Request(url, { headers: { accept } }),
    params: {},
    session: null,
    context: { services: {} },
  } as unknown as HttpContext;
}

const searchSchema = {
  "~standard": {
    version: 1 as const,
    vendor: "test",
    validate(value: unknown) {
      const record = value as Record<string, string>;
      const page = Number(record["page"] ?? "1");
      if (!Number.isFinite(page)) return { issues: [{ message: "bad page" }] };
      return { value: { page } };
    },
  },
};

const page = definePage<{ id: string }, { page: number }>({
  load: (pageCtx) => ({
    id: String((pageCtx.params as { id?: string }).id ?? ""),
  }),
  render: (props) => `h1:${String(props.id)}` as never,
  validateSearch: searchSchema,
});

const descriptors = [
  {
    id: "posts/$id",
    kind: "page" as const,
    path: "/posts/:id",
    mode: "exact" as const,
    source: "posts/$id.tsx",
  },
];
const tree = buildTree(descriptors);
const pages = [
  {
    name: "TodoDetailPage",
    source: "src/ui/pages/posts/$id.tsx",
    pattern: "/posts/:id",
    page,
  },
];

describe("SSR route pipeline", () => {
  test("returns envelope v2 with parsed search and matched params", async () => {
    const response = await renderRoute(ctx("http://localhost/posts/7?page=2"), {
      tree,
      pages,
    });
    const body = (await response.json()) as Record<string, unknown>;
    expect(body["version"]).toBe(2);
    expect(body["params"]).toEqual({ id: "7" });
    expect(body["search"]).toEqual({ page: 2 });
    expect(body["matches"]).toMatchObject([{ data: { id: "7" } }]);
    expect(body["component"]).toBe("/posts/:id"); // legacy field
  });

  test("invalid search maps to 400 before load", async () => {
    let loaded = false;
    const badPage = definePage({
      load: () => {
        loaded = true;
        return {};
      },
      render: () => null,
      validateSearch: searchSchema,
    });
    const response = await renderRoute(ctx("http://localhost/posts/7?page=x"), {
      tree,
      pages: [
        { name: "P", source: "p.tsx", pattern: "/posts/:id", page: badPage },
      ],
    });
    expect(response.status).toBe(400);
    expect(loaded).toBe(false);
  });

  test("redirect from beforeLoad maps to 3xx", async () => {
    const redirectPage = definePage({
      beforeLoad: () => redirect("/login"),
      render: () => null,
    });
    const response = await renderRoute(ctx("http://localhost/posts/7"), {
      tree,
      pages: [
        {
          name: "P",
          source: "p.tsx",
          pattern: "/posts/:id",
          page: redirectPage,
        },
      ],
    });
    expect(response.status).toBe(302);
    expect(((await response.json()) as { redirect?: string })["redirect"]).toBe(
      "/login"
    );
  });

  test("notFound from load maps to 404", async () => {
    const missingPage = definePage({
      load: () => notFound(),
      render: () => null,
    });
    const response = await renderRoute(ctx("http://localhost/posts/7"), {
      tree,
      pages: [
        {
          name: "P",
          source: "p.tsx",
          pattern: "/posts/:id",
          page: missingPage,
        },
      ],
    });
    expect(response.status).toBe(404);
  });

  test("streamed document carries the seed in the prologue", async () => {
    const response = await renderRoute(
      ctx("http://localhost/posts/7", "text/html"),
      {
        tree,
        pages,
        stream: true,
      }
    );
    const html = await response.text();
    const seedAt = html.indexOf("window.__KWIVA__");
    const bodyAt = html.indexOf("h1:7");
    expect(seedAt).toBeGreaterThan(-1);
    expect(bodyAt).toBeGreaterThan(seedAt);
  });
});
