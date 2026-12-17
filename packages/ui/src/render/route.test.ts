// Route renderer — middleware resolution/halt, staged headers, control flow.

import { describe, expect, test } from "bun:test";
import { createElement } from "react";

import {
  defineMiddleware,
  type HttpContext,
  type Middleware,
} from "@kwivajs/http";

import {
  definePage,
  notFound,
  redirect,
  type Page,
} from "../pages/define-page";
import type { DiscoveredLayout, LayoutProps } from "../pages/layout-resolution";
import { pagesFromRegistry } from "../pages/pages";
import { pageTree } from "../pages/tree";
import { renderRoute } from "./route";

function ctxFor(url: string, accept?: string): HttpContext {
  return {
    request: new Request(url, {
      headers: accept !== undefined ? { accept } : {},
    }),
    params: {},
    session: null,
  } as unknown as HttpContext;
}

function harness<TProps, TSearch>(
  page: Page<TProps, TSearch>,
  route = "/admin"
): {
  tree: ReturnType<typeof pageTree>;
  pages: ReturnType<typeof pagesFromRegistry>;
} {
  const pages = pagesFromRegistry([
    {
      name: "AdminPage",
      source: "src/ui/pages/admin.tsx",
      route,
      unit: page,
    },
  ]);
  return { pages, tree: pageTree(pages, []) };
}

describe("page middleware", () => {
  test("named refs run through the provided middleware groups", async () => {
    const seen: string[] = [];
    const auth = defineMiddleware(async (_ctx, next) => {
      seen.push("auth");
      return next();
    });
    const page = definePage({
      middleware: ["auth"],
      render: () => createElement("p", null, "admin"),
    });
    const { tree, pages } = harness(page);
    const response = await renderRoute(ctxFor("http://localhost/admin"), {
      tree,
      pages,
      middlewareGroups: { auth: [auth] },
    });
    expect(response.status).toBe(200);
    expect(seen).toEqual(["auth"]);
  });

  test("an unresolvable named ref fails loudly instead of rendering", async () => {
    let rendered = false;
    const page = definePage({
      middleware: ["auth"],
      render: () => {
        rendered = true;
        return createElement("p", null, "admin");
      },
    });
    const { tree, pages } = harness(page);
    await expect(
      renderRoute(ctxFor("http://localhost/admin"), { tree, pages })
    ).rejects.toThrow(/unknown middleware group "auth"/);
    expect(rendered).toBe(false);
  });

  test("middleware that neither continues nor responds throws", async () => {
    const halt = defineMiddleware(() => undefined);
    const page = definePage({
      middleware: [halt],
      render: () => createElement("p", null, "admin"),
    });
    const { tree, pages } = harness(page);
    await expect(
      renderRoute(ctxFor("http://localhost/admin"), { tree, pages })
    ).rejects.toThrow(/without calling next\(\)/);
  });

  test("staged headers are applied to short-circuit responses", async () => {
    const guard: Middleware = defineMiddleware(async (ctx) => {
      ctx.header("set-cookie", "sid=1");
      return new Response("blocked", { status: 401 });
    });
    const page = definePage({
      middleware: [guard],
      render: () => createElement("p", null, "admin"),
    });
    const { tree, pages } = harness(page);
    const response = await renderRoute(ctxFor("http://localhost/admin"), {
      tree,
      pages,
    });
    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toBe("sid=1");
  });
});

describe("page control flow", () => {
  test("document requests get a real redirect", async () => {
    const page = definePage({
      load: () => redirect("/login"),
      render: () => null,
    });
    const { tree, pages } = harness(page);
    const response = await renderRoute(ctxFor("http://localhost/admin"), {
      tree,
      pages,
    });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/login");
    expect(response.headers.get("content-type") ?? "").not.toContain(
      "application/json"
    );
  });

  test("JSON clients still get the redirect envelope", async () => {
    const page = definePage({
      load: () => redirect("/login"),
      render: () => null,
    });
    const { tree, pages } = harness(page);
    const response = await renderRoute(
      ctxFor("http://localhost/admin", "application/json"),
      { tree, pages }
    );
    expect(response.status).toBe(302);
    expect(await response.json()).toMatchObject({
      version: 2,
      status: 302,
      redirect: "/login",
    });
  });

  test("document not-found renders the HTML 404 shell", async () => {
    const page = definePage({
      load: () => notFound(),
      render: () => null,
    });
    const { tree, pages } = harness(page);
    const response = await renderRoute(ctxFor("http://localhost/admin"), {
      tree,
      pages,
    });
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("404");
  });

  test("JSON not-found keeps the envelope", async () => {
    const page = definePage({
      load: () => notFound(),
      render: () => null,
    });
    const { tree, pages } = harness(page);
    const response = await renderRoute(
      ctxFor("http://localhost/admin", "application/json"),
      { tree, pages }
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ version: 2, status: 404 });
  });

  test("an unmatched document request renders the HTML 404 shell", async () => {
    const { tree, pages } = harness(definePage({ render: () => null }));
    const response = await renderRoute(ctxFor("http://localhost/nope"), {
      tree,
      pages,
    });
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("404");
  });

  test("an unmatched JSON request keeps the not-found envelope", async () => {
    const { tree, pages } = harness(definePage({ render: () => null }));
    const response = await renderRoute(
      ctxFor("http://localhost/nope", "application/json"),
      { tree, pages }
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ version: 2, status: 404 });
  });
});

describe("automatic SSR query hydration", () => {
  function queryHarness() {
    const queryState = {
      queries: [
        {
          queryKey: ["kwiva", "PostsController", "list"],
          state: { data: [{ id: 1 }] },
        },
      ],
    };
    let creates = 0;
    let flushes = 0;
    const rendering = {
      createClient: () => {
        creates += 1;
        return { id: creates };
      },
      flush: async () => {
        flushes += 1;
        return flushes < 2;
      },
      dehydrate: () => queryState,
    };
    const seen: Array<{ client: unknown; state: unknown }> = [];
    const layout: DiscoveredLayout = {
      path: "root.tsx",
      module: {
        default: ({
          children,
          queryClient,
          queryState: state,
        }: LayoutProps) => {
          seen.push({ client: queryClient, state });
          return createElement(
            "div",
            null,
            state === queryState ? "seeded" : "pending",
            children
          );
        },
      },
    };
    const page = definePage({
      render: () => createElement("p", null, "body"),
    });
    const { tree, pages } = harness(page, "/posts");
    return {
      queryState,
      layout,
      page,
      tree,
      pages,
      rendering,
      seen,
      counts: () => ({ creates, flushes }),
    };
  }

  test("buffered documents create, flush, dehydrate, and seed the cache", async () => {
    const h = queryHarness();
    const response = await renderRoute(ctxFor("http://localhost/posts"), {
      tree: h.tree,
      pages: h.pages,
      layouts: [h.layout],
      queryRendering: h.rendering,
    });
    expect(response.status).toBe(200);
    expect(h.counts().creates).toBe(1);
    expect(h.counts().flushes).toBeGreaterThanOrEqual(2);
    const last = h.seen.at(-1);
    expect(last?.client).toEqual({ id: 1 });
    expect(last?.state).toBe(h.queryState);
    const text = await response.text();
    expect(text).toContain("seeded");
    expect(text).toContain("body");
    expect(text).toContain("PostsController");
  });

  test("JSON envelopes and streaming renders skip query discovery", async () => {
    const json = queryHarness();
    const jsonResponse = await renderRoute(
      ctxFor("http://localhost/posts", "application/json"),
      {
        tree: json.tree,
        pages: json.pages,
        layouts: [json.layout],
        queryRendering: json.rendering,
      }
    );
    expect(jsonResponse.status).toBe(200);
    expect(json.counts().creates).toBe(0);

    const stream = queryHarness();
    const streamResponse = await renderRoute(ctxFor("http://localhost/posts"), {
      tree: stream.tree,
      pages: stream.pages,
      layouts: [stream.layout],
      queryRendering: stream.rendering,
      stream: true,
    });
    expect(stream.counts().creates).toBe(0);
    expect(await streamResponse.text()).toContain("pending");
  });
});

describe("route pipeline hardening", () => {
  test("negotiated responses carry Vary: Accept", async () => {
    const { tree, pages } = harness(
      definePage({ render: () => createElement("p", null, "ok") })
    );
    const doc = await renderRoute(ctxFor("http://localhost/admin"), {
      tree,
      pages,
    });
    expect(doc.headers.get("vary")?.toLowerCase()).toContain("accept");
    const json = await renderRoute(
      ctxFor("http://localhost/admin", "application/json"),
      { tree, pages }
    );
    expect(json.headers.get("vary")?.toLowerCase()).toContain("accept");
    const missing = await renderRoute(ctxFor("http://localhost/nope"), {
      tree,
      pages,
    });
    expect(missing.headers.get("vary")?.toLowerCase()).toContain("accept");
  });

  test("vary appends instead of replacing an upstream value", async () => {
    const guard: Middleware = defineMiddleware(async (ctx) => {
      ctx.header("set-cookie", "sid=1");
      return new Response("blocked", {
        status: 401,
        headers: { vary: "Accept-Encoding" },
      });
    });
    const page = definePage({ middleware: [guard], render: () => null });
    const { tree, pages } = harness(page);
    const response = await renderRoute(ctxFor("http://localhost/admin"), {
      tree,
      pages,
    });
    expect(response.headers.get("set-cookie")).toBe("sid=1");
    const vary = response.headers.get("vary")?.toLowerCase() ?? "";
    expect(vary).toContain("accept-encoding");
    expect(vary).toContain("accept");
  });

  test("redirect from middleware maps to 302", async () => {
    const guard: Middleware = defineMiddleware(async () => redirect("/login"));
    const page = definePage({ middleware: [guard], render: () => null });
    const { tree, pages } = harness(page);
    const response = await renderRoute(ctxFor("http://localhost/admin"), {
      tree,
      pages,
    });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/login");
  });

  test("notFound from middleware maps to 404", async () => {
    const guard: Middleware = defineMiddleware(async () => notFound());
    const page = definePage({ middleware: [guard], render: () => null });
    const { tree, pages } = harness(page);
    const response = await renderRoute(ctxFor("http://localhost/admin"), {
      tree,
      pages,
    });
    expect(response.status).toBe(404);
  });

  test("beforeLoad sees validated search", async () => {
    let seen: unknown;
    const page = definePage({
      validateSearch: {
        "~standard": {
          version: 1 as const,
          vendor: "test",
          validate(value: unknown) {
            const record = value as Record<string, string>;
            return { value: { page: Number(record["page"] ?? "1") } };
          },
        },
      },
      beforeLoad: (ctx) => {
        seen = ctx.search;
      },
      render: () => null,
    });
    const { tree, pages } = harness(page);
    await renderRoute(ctxFor("http://localhost/admin?page=3"), {
      tree,
      pages,
    });
    expect(seen).toEqual({ page: 3 });
  });

  test("envelope and seed carry the full URL and validated search", async () => {
    const page = definePage({ render: () => createElement("p", null, "ok") });
    const { tree, pages } = harness(page);
    const json = (await (
      await renderRoute(
        ctxFor("http://localhost/admin?tab=a", "application/json"),
        {
          tree,
          pages,
        }
      )
    ).json()) as Record<string, unknown>;
    expect(json["url"]).toBe("/admin?tab=a");
    expect(json["search"]).toEqual({ tab: "a" });

    const html = await (
      await renderRoute(ctxFor("http://localhost/admin?tab=a"), { tree, pages })
    ).text();
    expect(html).toContain("/admin?tab=a");
    expect(html).toContain("tab");
  });

  test("negotiates JSON for vendor +json types and ignores q=0", async () => {
    const { tree, pages } = harness(
      definePage({ render: () => createElement("p", null, "ok") })
    );
    const vendor = await renderRoute(
      ctxFor("http://localhost/admin", "application/vnd.api+json"),
      { tree, pages }
    );
    expect(vendor.headers.get("content-type")).toContain("application/json");
    const refused = await renderRoute(
      ctxFor("http://localhost/admin", "application/json;q=0, text/html"),
      { tree, pages }
    );
    expect(refused.headers.get("content-type")).toContain("text/html");
  });

  test("a dynamic layout mirror wraps its dynamic page", async () => {
    const layouts: DiscoveredLayout[] = [
      {
        path: "root.tsx",
        module: {
          default: ({ children }: LayoutProps) =>
            createElement("div", { "data-root": "" }, children),
        },
      },
      {
        path: "posts/$id.tsx",
        module: {
          default: ({ children }: LayoutProps) =>
            createElement("article", { "data-post": "" }, children),
        },
      },
    ];
    const page = definePage({
      render: () => createElement("p", null, "post"),
    });
    const pages = pagesFromRegistry([
      {
        name: "PostPage",
        source: "src/ui/pages/posts/$id.tsx",
        route: "/posts/:id",
        unit: page,
      },
    ]);
    const tree = pageTree(pages, layouts);
    const envelope = (await (
      await renderRoute(
        ctxFor("http://localhost/posts/7", "application/json"),
        {
          tree,
          pages,
          layouts,
        }
      )
    ).json()) as Record<string, unknown>;
    expect(envelope["layouts"]).toEqual(["root.tsx", "posts/$id.tsx"]);
    const html = await (
      await renderRoute(ctxFor("http://localhost/posts/7"), {
        tree,
        pages,
        layouts,
      })
    ).text();
    expect(html).toContain("data-root");
    expect(html).toContain("data-post");
  });
});
