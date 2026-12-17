// Automatic SSR query hydration — real `@kwivajs/client` hooks through the
// `@kwivajs/ui` renderer, with the query engine sealed behind the adapter.

import { afterEach, describe, expect, test } from "bun:test";
import { createElement } from "react";

import {
  ClientProvider,
  createQueryRendering,
  initClient,
  resetClient,
  useList,
} from "./index";
import type { HttpContext } from "@kwivajs/http";
import {
  definePage,
  pageTree,
  pagesFromRegistry,
  parseSeed,
  renderRoute,
  type DiscoveredLayout,
  type LayoutProps,
} from "@kwivajs/ui";

interface PostsBody {
  readonly items: string[];
}

function Probe() {
  const query = useList<PostsBody>("PostsController.list", {
    query: {},
  });
  if (query.data !== undefined) {
    return createElement("p", null, query.data.items.join(","));
  }
  return createElement("p", null, query.isPending ? "loading" : "error");
}

function RootLayout({ children, queryClient, queryState }: LayoutProps) {
  return createElement(ClientProvider, {
    client: queryClient as never,
    dehydratedState: queryState as never,
    children,
  });
}

describe("SSR query hydration", () => {
  afterEach(() => {
    resetClient();
  });

  test("rendered queries are fetched once, dehydrated, and seeded", async () => {
    let calls = 0;
    initClient({
      baseUrl: "http://localhost",
      routes: {
        "PostsController.list": { method: "GET", path: "/posts" },
      },
      instance: {
        handle: async (request: Request) => {
          calls += 1;
          expect(new URL(request.url).pathname).toBe("/posts");
          // The per-render query client forwards the incoming request's
          // auth/tenant headers instead of a shared global.
          expect(request.headers.get("cookie")).toBe("sid=abc");
          return Response.json({ items: ["hello"] });
        },
      },
    });

    const page = definePage({
      render: () => createElement(Probe),
    });
    const pages = pagesFromRegistry([
      {
        name: "PostsPage",
        source: "src/ui/pages/posts.tsx",
        route: "/posts",
        unit: page,
      },
    ]);
    const layout: DiscoveredLayout = {
      path: "root.tsx",
      module: { default: RootLayout },
    };
    const ctxFor = (): HttpContext =>
      ({
        request: new Request("http://localhost/posts", {
          headers: { cookie: "sid=abc" },
        }),
        params: {},
        session: null,
      }) as unknown as HttpContext;
    const render = () =>
      renderRoute(ctxFor(), {
        tree: pageTree(pages, [layout]),
        pages,
        layouts: [layout],
        queryRendering: createQueryRendering(),
      });

    const response = await render();

    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain("hello");
    expect(text).not.toContain("loading");
    expect(calls).toBe(1);

    // A second document render gets a fresh query client: no cross-request
    // cache reuse, so the route is called again.
    await render();
    expect(calls).toBe(2);

    const match = /window\.__KWIVA__ = (\{.*?\});/s.exec(text);
    expect(match).not.toBeNull();
    const seed = parseSeed(JSON.parse(match![1]!) as unknown);
    const query = seed.query as {
      queries: Array<{ state: { data: PostsBody } }>;
    };
    expect(query.queries).toHaveLength(1);
    expect(query.queries[0]?.state.data).toEqual({ items: ["hello"] });
  });
});
