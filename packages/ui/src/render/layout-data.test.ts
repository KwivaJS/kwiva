// Layout loaders — parallel chain loading, page ctx access, envelope/seed
// wiring, and client composition with per-layout data.

import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { HttpContext } from "@kwivajs/http";

import { definePage, redirect } from "../pages/define-page";
import type { DiscoveredLayout, LayoutProps } from "../pages/layout-resolution";
import { pagesFromRegistry } from "../pages/pages";
import { pageTree } from "../pages/tree";
import { renderPageState, type BundledPage } from "../navigation";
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

function layout(
  path: string,
  component: (props: LayoutProps) => ReturnType<typeof createElement> | null,
  extra: Record<string, unknown> = {}
): DiscoveredLayout {
  return { path, module: { default: component, ...extra } };
}

describe("layout loaders", () => {
  test("loaders run for the matched chain and reach the page ctx", async () => {
    const seen: string[] = [];
    const root = layout(
      "root.tsx",
      ({ children }) => createElement("div", { "data-root": "1" }, children),
      {
        load: () => {
          seen.push("root");
          return { appName: "Kwiva" };
        },
      }
    );
    const admin = layout(
      "admin.tsx",
      ({ children }) => createElement("section", null, children),
      {
        load: async () => {
          seen.push("admin");
          return { tenant: "acme" };
        },
      }
    );
    const page = definePage({
      load: (ctx) => {
        const tenant = ctx.layoutData?.["admin.tsx"]?.["tenant"];
        return { tenant: typeof tenant === "string" ? tenant : null };
      },
      render: ({ tenant }: { tenant: string | null }) =>
        createElement("p", null, tenant ?? "none"),
    });
    const pages = pagesFromRegistry([
      {
        name: "AdminPage",
        source: "src/ui/pages/admin.tsx",
        route: "/admin",
        unit: page,
      },
    ]);
    const response = await renderRoute(
      ctxFor("http://localhost/admin", "application/json"),
      { tree: pageTree(pages, [root, admin]), pages, layouts: [root, admin] }
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      layoutData?: Record<string, Record<string, unknown>>;
      props: { tenant: string | null };
    };
    expect(body.props.tenant).toBe("acme");
    expect(body.layoutData).toEqual({
      "root.tsx": { appName: "Kwiva" },
      "admin.tsx": { tenant: "acme" },
    });
    expect(seen.sort()).toEqual(["admin", "root"]);
  });

  test("a layout redirect short-circuits the page", async () => {
    const root = layout(
      "root.tsx",
      ({ children }) => createElement("div", null, children),
      { load: () => redirect("/login") }
    );
    const page = definePage({ render: () => createElement("p", null, "x") });
    const pages = pagesFromRegistry([
      {
        name: "Home",
        source: "src/ui/pages/index.tsx",
        route: "/",
        unit: page,
      },
    ]);
    const response = await renderRoute(ctxFor("http://localhost/"), {
      tree: pageTree(pages, [root]),
      pages,
      layouts: [root],
    });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/login");
  });

  test("layouts without loaders stay undefined (no wire noise)", async () => {
    const root = layout("root.tsx", ({ children }) =>
      createElement("div", null, children)
    );
    const page = definePage({ render: () => createElement("p", null, "x") });
    const pages = pagesFromRegistry([
      {
        name: "Home",
        source: "src/ui/pages/index.tsx",
        route: "/",
        unit: page,
      },
    ]);
    const response = await renderRoute(
      ctxFor("http://localhost/", "application/json"),
      { tree: pageTree(pages, [root]), pages, layouts: [root] }
    );
    const body = (await response.json()) as Record<string, unknown>;
    expect("layoutData" in body).toBe(false);
  });

  test("client composition injects each layout's own data", () => {
    const root = ({ children, data }: LayoutProps) =>
      createElement(
        "div",
        { "data-app": String(data?.["appName"] ?? "") },
        children
      );
    const admin = ({ children, data }: LayoutProps) =>
      createElement(
        "div",
        { "data-tenant": String(data?.["tenant"] ?? "") },
        children
      );
    const layouts: DiscoveredLayout[] = [
      layout("root.tsx", root),
      layout("admin.tsx", admin),
    ];
    const page = definePage({ render: () => createElement("p", null, "body") });
    const markup = renderToStaticMarkup(
      renderPageState(
        {
          url: "/admin",
          component: "/admin",
          props: {},
          session: null,
          pattern: "/admin",
          layoutData: {
            "admin.tsx": { tenant: "acme" },
            "root.tsx": { appName: "Kwiva" },
          },
        },
        [{ pattern: "/admin", page: page as never }] satisfies BundledPage[],
        layouts
      )
    );
    expect(markup).toContain('data-app="Kwiva"');
    expect(markup).toContain('data-tenant="acme"');
  });
});
