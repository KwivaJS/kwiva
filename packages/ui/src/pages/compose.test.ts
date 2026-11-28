// Shared composeTree parity — server renderers and client renderPageState must
// produce the same tree shape, boundary included.

import { describe, expect, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { DiscoveredLayout, LayoutProps } from "./layout-resolution";

import { composeTree } from "./compose";
import { ErrorBoundary, type ErrorBoundaryProps } from "./error-boundary";
import { definePage } from "./define-page";
import {
  renderPageState,
  type BundledPage,
  type PageState,
} from "../navigation";

function layout(name: string): DiscoveredLayout {
  return {
    path: `${name}.tsx`,
    module: {
      default: ({ children, session, url, params }: LayoutProps) =>
        createElement(
          "div",
          {
            "data-layout": name,
            "data-url": url,
            "data-id": params["id"] ?? "",
            "data-session": session === null ? "none" : "some",
          },
          children
        ),
    },
  };
}

const LAYOUTS: DiscoveredLayout[] = [
  layout("root"),
  layout("admin"),
  layout("admin/users"),
];

function state(overrides: Partial<PageState> = {}): PageState {
  return {
    url: "/admin/users?q=1",
    component: "/admin/users",
    props: {},
    session: null,
    pattern: "/admin/users",
    params: { id: "7" },
    ...overrides,
  };
}

describe("composeTree parity", () => {
  test("server and client produce the same nested layout tree", () => {
    const page = definePage({
      render: () => createElement("p", null, "body"),
    });
    const server = composeTree(createElement("p", null, "body"), {
      layouts: LAYOUTS,
      pathname: "/admin/users",
      url: "/admin/users?q=1",
      session: null,
      params: { id: "7" },
      boundary: true,
      errorComponent: page.errorComponent,
    });
    const client = renderPageState(
      state(),
      [
        { pattern: "/admin/users", page: page as never },
      ] satisfies BundledPage[],
      LAYOUTS
    );
    const markup = renderToStaticMarkup(server);
    expect(renderToStaticMarkup(client)).toBe(markup);
    expect(markup).toContain('data-layout="root"');
    expect(markup).toContain('data-layout="admin"');
    expect(markup).toContain('data-layout="admin/users"');
    expect(markup.indexOf('data-layout="root"')).toBeLessThan(
      markup.indexOf('data-layout="admin/users"')
    );
    expect(markup).toContain('data-url="/admin/users?q=1"');
    expect(markup).toContain('data-id="7"');
    expect(markup).toContain('data-session="none"');
  });

  test("both sides wrap the page in the same route boundary", () => {
    const page = definePage({
      render: () => createElement("p", null, "body"),
      errorComponent: () => createElement("p", null, "fallback"),
    });
    const options = {
      layouts: [],
      pathname: "/admin/users",
      url: "/admin/users",
      session: null,
      params: {},
      boundary: true,
      errorComponent: page.errorComponent,
    };
    const server = composeTree(createElement("p", null, "body"), options);
    const client = renderPageState(
      state(),
      [{ pattern: "/admin/users", page: page as never }],
      []
    );
    expect(renderToStaticMarkup(client)).toBe(renderToStaticMarkup(server));
    for (const tree of [server, client]) {
      expect((tree as ReactElement).type).toBe(ErrorBoundary);
      const { fallback } = (tree as ReactElement).props as ErrorBoundaryProps;
      expect(typeof fallback).toBe("function");
      if (typeof fallback === "function") {
        expect(
          renderToStaticMarkup(fallback(new Error("boom"), () => {}))
        ).toContain("fallback");
      }
    }
  });

  test("omitting boundary keeps the server renderer's original shape", () => {
    const server = composeTree(createElement("p", null, "body"), {
      layouts: LAYOUTS,
      pathname: "/admin/users",
      url: "/admin/users",
      session: null,
      params: {},
    });
    expect(renderToStaticMarkup(server).startsWith("<div")).toBe(true);
    expect(renderToStaticMarkup(server)).not.toContain("ErrorBoundary");
  });
});
