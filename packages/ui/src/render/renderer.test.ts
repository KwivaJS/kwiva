// Renderer + pages controller — SSR pipeline over real requests.

import { describe, expect, test } from "bun:test";
import { createElement } from "react";

import { createAppContext, createLogger } from "@kwivajs/core";
import {
  bootApp,
  createServer,
  defineMiddleware,
  type HttpContext,
} from "@kwivajs/http";

import { definePage, notFound, redirect } from "../pages/define-page";
import { pagesFromRegistry } from "../pages/pages";
import { createPagesController } from "./server";
import { renderPage } from "./page-route";

function ctxFor(url: string, accept?: string): HttpContext {
  return {
    request: new Request(url, {
      headers: accept !== undefined ? { accept } : {},
    }),
    params: {},
    session: null,
  } as unknown as HttpContext;
}

describe("renderPage", () => {
  test("renders load props inside layouts with head + seed", async () => {
    const page = definePage({
      load: async () => ({ title: "Hello" }),
      render: ({ title }: { title: string }) => createElement("p", null, title),
      head: { title: "Posts" },
    });
    const res = await renderPage(page, ctxFor("http://localhost/posts"), {
      layouts: [
        {
          path: "root.tsx",
          module: {
            default: ({ children }: { children: unknown }) =>
              createElement("main", null, children as never),
          },
        },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("<title>Posts</title>");
    expect(html).toContain("<main><p>Hello</p></main>");
    expect(html).toContain('window.__KWIVA__ = {"__devalue":');
    expect(html).toContain('src="/__kwiva/client.js"');
  });

  test("escapes head content", async () => {
    const page = definePage({
      render: () => null,
      head: { title: '<script>alert("x")</script>' },
    });
    const res = await renderPage(page, ctxFor("http://localhost/"));
    const html = await res.text();
    expect(html).not.toContain('<script>alert("x")</script>');
    expect(html).toContain("&lt;script&gt;");
  });

  test("redirect and notFound map to responses", async () => {
    const login = definePage({
      load: () => redirect("/login"),
      render: () => null,
    });
    const redirected = await renderPage(
      login,
      ctxFor("http://localhost/admin")
    );
    expect(redirected.status).toBe(302);
    expect(redirected.headers.get("location")).toBe("/login");

    const missing = definePage({
      load: () => notFound(),
      render: () => null,
    });
    const notFoundRes = await renderPage(
      missing,
      ctxFor("http://localhost/nope")
    );
    expect(notFoundRes.status).toBe(404);
    expect(await notFoundRes.text()).toContain("404");
  });

  test("JSON accept returns the data envelope", async () => {
    const page = definePage({
      load: async () => ({ n: 1 }),
      render: () => null,
    });
    const res = await renderPage(
      page,
      ctxFor("http://localhost/posts", "application/json"),
      {
        pattern: "/posts",
      }
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      version: 2,
      status: 200,
      component: "/posts",
      pattern: "/posts",
      url: "/posts",
      props: { n: 1 },
      head: {},
    });
  });
});

describe("pagesFromRegistry", () => {
  const render = (): null => null;

  test("explicit path wins over derivation", () => {
    const pages = pagesFromRegistry([
      {
        name: "PostsIndexPage",
        source: "src/ui/pages/posts/index.tsx",
        unit: definePage("/custom", { render }),
        route: "/posts",
      },
    ]);
    expect(pages).toHaveLength(1);
    expect(pages[0]?.pattern).toBe("/custom");
  });

  test("derived routes pass through; duplicates throw", () => {
    const pages = pagesFromRegistry([
      {
        name: "APage",
        source: "a.tsx",
        unit: definePage({ render }),
        route: "/a",
      },
    ]);
    expect(pages[0]?.pattern).toBe("/a");
    expect(() =>
      pagesFromRegistry([
        {
          name: "A",
          source: "a.tsx",
          unit: definePage({ render }),
          route: "/x",
        },
        {
          name: "B",
          source: "b.tsx",
          unit: definePage({ render }),
          route: "/x",
        },
      ])
    ).toThrow(/duplicate page pattern/);
  });

  test("pattern-less units throw descriptively", () => {
    expect(() =>
      pagesFromRegistry([
        {
          name: "additive:0",
          source: "<additive>",
          unit: definePage({ render }),
        },
      ])
    ).toThrow(/no route/);
  });

  test("non-page units are skipped", () => {
    expect(
      pagesFromRegistry([
        { name: "helper", source: "h.ts", unit: { nope: true } },
      ])
    ).toEqual([]);
  });
});

describe("createPagesController", () => {
  test("serves pages through the pipeline with middleware + params", async () => {
    const seen: string[] = [];
    const guard = defineMiddleware(async (ctx, next) => {
      seen.push(`guard:${ctx.params["id"] ?? "-"}`);
      return next(ctx);
    });
    const controller = createPagesController(
      pagesFromRegistry([
        {
          name: "PostPage",
          source: "src/ui/pages/posts/$id.tsx",
          unit: definePage({
            middleware: [guard],
            load: async (ctx) => ({ id: ctx.params["id"] ?? "?" }),
            render: ({ id }: { id: string }) =>
              createElement("h1", null, `post ${id}`),
          }),
          route: "/posts/:id",
        },
      ])
    );
    const server = createServer({ port: 0 });
    bootApp(server, {
      appCtx: createAppContext(
        { app: { name: "pages-test" } } as never,
        {},
        {},
        {},
        {},
        createLogger({ level: "error" })
      ),
      controllers: [{ name: "PagesController", controller }],
    });
    const res = await server.handle(new Request("http://localhost/posts/7"));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<h1>post 7</h1>");
    expect(seen).toEqual(["guard:7"]);

    const json = await server.handle(
      new Request("http://localhost/posts/7", {
        headers: { accept: "application/json" },
      })
    );
    expect(await json.json()).toMatchObject({
      version: 2,
      component: "/posts/:id",
      pattern: "/posts/:id",
      url: "/posts/7",
      params: { id: "7" },
      props: { id: "7" },
      matches: [{ data: { id: "7" } }],
      head: {},
    });
  });
});
