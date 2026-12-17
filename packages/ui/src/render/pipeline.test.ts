// One SSR pipeline — staged headers on success, matched-layout head merging,
// and the not-found path.

import { describe, expect, test } from "bun:test";
import { createElement } from "react";

import { defineMiddleware, type HttpContext } from "@kwivajs/http";

import { definePage } from "../pages/define-page";
import type { DiscoveredLayout } from "../pages/layout-resolution";
import { pagesFromRegistry } from "../pages/pages";
import { pageTree } from "../pages/tree";
import { renderPage } from "./page-route";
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

function harness(route: string, layouts: DiscoveredLayout[] = []) {
  const page = definePage({ render: () => createElement("p", null, "body") });
  const pages = pagesFromRegistry([
    {
      name: "TestPage",
      source: "src/ui/pages/test.tsx",
      route,
      unit: page,
    },
  ]);
  return { page, pages, tree: pageTree(pages, layouts) };
}

function layout(path: string, head: Record<string, unknown>): DiscoveredLayout {
  return {
    path,
    module: {
      default: ({ children }: { children?: unknown }) =>
        createElement("div", { "data-layout": path }, children as never),
      head,
    },
  };
}

describe("one SSR pipeline", () => {
  test("staged headers reach successful document responses", async () => {
    const guard = defineMiddleware(async (ctx, next) => {
      ctx.header("set-cookie", "sid=1");
      return next(ctx);
    });
    const page = definePage({
      middleware: [guard],
      render: () => createElement("p", null, "ok"),
    });
    const pages = pagesFromRegistry([
      {
        name: "GuardedPage",
        source: "src/ui/pages/guarded.tsx",
        route: "/admin",
        unit: page,
      },
    ]);
    const response = await renderRoute(ctxFor("http://localhost/admin"), {
      tree: pageTree(pages, []),
      pages,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toBe("sid=1");
    expect(await response.text()).toContain("ok");

    const streamed = await renderRoute(ctxFor("http://localhost/admin"), {
      tree: pageTree(pages, []),
      pages,
      stream: true,
    });
    expect(streamed.status).toBe(200);
    expect(streamed.headers.get("set-cookie")).toBe("sid=1");
    await streamed.text();
  });

  test("the deprecated renderPage entry shares the pipeline", async () => {
    const guard = defineMiddleware(async (ctx, next) => {
      ctx.header("set-cookie", "legacy=1");
      return next(ctx);
    });
    const page = definePage({
      middleware: [guard],
      render: () => createElement("p", null, "legacy"),
    });
    const response = await renderPage(page, ctxFor("http://localhost/"));
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toBe("legacy=1");
    expect(await response.text()).toContain("legacy");
  });

  test("layout head merges only layouts matched by the pathname", async () => {
    const layouts = [
      layout("root.tsx", {
        title: "Root",
        meta: [{ name: "root", content: "1" }],
      }),
      layout("admin.tsx", { meta: [{ name: "admin", content: "1" }] }),
    ];
    const posts = harness("/posts", layouts);
    const postsHtml = await (
      await renderRoute(ctxFor("http://localhost/posts"), {
        tree: posts.tree,
        pages: posts.pages,
        layouts,
      })
    ).text();
    expect(postsHtml).toContain("<title>Root</title>");
    expect(postsHtml).toContain('name="root"');
    expect(postsHtml).not.toContain('name="admin"');

    const admin = harness("/admin", layouts);
    const adminHtml = await (
      await renderRoute(ctxFor("http://localhost/admin"), {
        tree: admin.tree,
        pages: admin.pages,
        layouts,
      })
    ).text();
    expect(adminHtml).toContain('name="root"');
    expect(adminHtml).toContain('name="admin"');
  });

  test("the tree carries no dead notFound node and /404 stays a 404", async () => {
    const { pages, tree } = harness("/posts");
    expect(tree.nodes.some((node) => node.kind === "notFound")).toBe(false);
    const response = await renderRoute(ctxFor("http://localhost/404"), {
      tree,
      pages,
    });
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("404");
  });

  test("duplicate meta entries collapse with the page winning", async () => {
    const layouts = [
      layout("root.tsx", {
        meta: [{ name: "description", content: "layout" }],
      }),
    ];
    const page = definePage({
      render: () => createElement("p", null, "body"),
      head: { meta: [{ name: "description", content: "page" }] },
    });
    const pages = pagesFromRegistry([
      {
        name: "MetaPage",
        source: "src/ui/pages/meta.tsx",
        route: "/meta",
        unit: page,
      },
    ]);
    const html = await (
      await renderRoute(ctxFor("http://localhost/meta"), {
        tree: pageTree(pages, layouts),
        pages,
        layouts,
      })
    ).text();
    const occurrences = html.match(/name="description"/g) ?? [];
    expect(occurrences).toHaveLength(1);
    expect(html).toContain('content="page"');
    expect(html).not.toContain('content="layout"');
  });
});
