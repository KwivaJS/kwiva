// Navigation — resolution, envelopes, events, Link, hydration.

import { afterEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { Window } from "happy-dom";

import { definePage } from "../pages/define-page";
import {
  compileHref,
  fetchEnvelope,
  hydrateApp,
  Link,
  resolvePage,
  RouterEvents,
  usePage,
  useRouter,
  type BundledPage,
} from "./index";

let happyWindow: Window | undefined;

function setupDom(url: string): void {
  teardownDom();
  happyWindow = new Window({ url });
  const window = happyWindow;
  const keep = new Set([
    "fetch",
    "Request",
    "Response",
    "Headers",
    "WebSocket",
    "EventSource",
    "FormData",
    "URL",
    "URLSearchParams",
    "Blob",
    "File",
  ]);
  for (const key of Object.getOwnPropertyNames(window)) {
    if (keep.has(key)) continue;
    if (!(key in globalThis)) {
      (globalThis as Record<string, unknown>)[key] = (
        window as unknown as Record<string, unknown>
      )[key];
    }
  }
  (globalThis as Record<string, unknown>)["window"] = window;
  (globalThis as Record<string, unknown>)["document"] = window.document;
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
}

function teardownDom(): void {
  if (happyWindow !== undefined) {
    void happyWindow.happyDOM?.close?.();
    happyWindow = undefined;
  }
}

afterEach(() => {
  teardownDom();
});

const PostsPage = definePage({
  load: async () => ({ title: "Posts" }),
  render: ({ title }: { title: string }) =>
    createElement(
      "div",
      null,
      createElement("p", null, `posts:${title}`),
      createElement(Link, { to: "/about" }, "go")
    ),
});
const AboutPage = definePage({
  load: async () => ({ title: "About" }),
  render: ({ title }: { title: string }) =>
    createElement("p", null, `about:${title}`),
});

const PAGES: BundledPage[] = [
  { pattern: "/posts", page: PostsPage as never },
  { pattern: "/about", page: AboutPage as never },
];

describe("resolvePage", () => {
  test("matches patterns; throws when none match", () => {
    expect(resolvePage("/posts", PAGES).pattern).toBe("/posts");
    expect(resolvePage("/about", PAGES).pattern).toBe("/about");
    expect(() => resolvePage("/nope", PAGES)).toThrow(/no page matches/);
  });
});

describe("fetchEnvelope", () => {
  test("returns the envelope for JSON responses", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ component: "/about", url: "/about", props: {} })
      )) as unknown as typeof fetch;
    try {
      const envelope = await fetchEnvelope("http://localhost/about");
      expect(envelope).toEqual({
        component: "/about",
        url: "/about",
        props: {},
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("throws on non-OK and malformed envelopes", async () => {
    const realFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () =>
        new Response("nope", { status: 500 })) as unknown as typeof fetch;
      await expect(fetchEnvelope("http://localhost/x")).rejects.toThrow(
        /status 500/
      );
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({ nope: true })
        )) as unknown as typeof fetch;
      await expect(fetchEnvelope("http://localhost/x")).rejects.toThrow(
        /invalid page envelope/
      );
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("RouterEvents", () => {
  test("on/emit round-trips; unsubscribe works", () => {
    const events = new RouterEvents();
    const seen: string[] = [];
    const off = events.on("start", ({ url }) => {
      seen.push(url);
    });
    events.emit("start", { url: "/a" });
    off();
    events.emit("start", { url: "/b" });
    expect(seen).toEqual(["/a"]);
  });
});

describe("hydrateApp", () => {
  test("hydrates the seed and soft-navigates on Link click", async () => {
    setupDom("http://localhost/posts");
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          component: "/about",
          url: "/about",
          props: { title: "About" },
        })
      )) as unknown as typeof fetch;
    try {
      document.body.innerHTML =
        '<div id="root"><div><p>posts:Posts</p><a href="/about">go</a></div></div>';
      (globalThis as Record<string, unknown>).__KWIVA__ = {
        props: { title: "Posts" },
        session: null,
      };
      const events = new RouterEvents();
      const seen: string[] = [];
      events.on("start", ({ url }) => seen.push(`start:${url}`));
      events.on("finish", ({ url }) => seen.push(`finish:${url}`));
      let unmount: (() => void) | undefined;
      await act(async () => {
        unmount = hydrateApp({ pages: PAGES, events });
      });
      expect(document.getElementById("root")?.textContent).toContain(
        "posts:Posts"
      );
      const anchor = document.querySelector('a[href="/about"]');
      expect(anchor).not.toBeNull();
      await act(async () => {
        anchor?.dispatchEvent(
          new (
            window as unknown as { MouseEvent: typeof MouseEvent }
          ).MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })
        );
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(seen).toEqual(["start:/about", "finish:/about"]);
      expect(window.location.pathname).toBe("/about");
      expect(document.getElementById("root")?.textContent).toContain(
        "about:About"
      );
      await act(async () => {
        unmount?.();
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("hydrates an unmatched URL through the bundled /404 page", async () => {
    setupDom("http://localhost/nope");
    document.body.innerHTML = '<div id="root"><p>missing</p></div>';
    (globalThis as Record<string, unknown>).__KWIVA__ = {
      props: {},
      session: null,
      url: "/nope",
    };
    const pages: BundledPage[] = [
      ...PAGES,
      {
        pattern: "/404",
        page: definePage({
          render: () => createElement("p", null, "missing"),
        }) as never,
      },
    ];
    let unmount: (() => void) | undefined;
    await act(async () => {
      unmount = hydrateApp({ pages });
    });
    expect(document.getElementById("root")?.textContent).toContain("missing");
    await act(async () => {
      unmount?.();
    });
  });

  test("usePage/useRouter throw outside a navigated tree", async () => {
    setupDom("http://localhost/posts");
    const { createRoot } = await import("react-dom/client");
    function PageProbe(): null {
      usePage();
      return null;
    }
    function RouterProbe(): null {
      useRouter();
      return null;
    }
    for (const Probe of [PageProbe, RouterProbe]) {
      const el = document.createElement("div");
      document.body.appendChild(el);
      const root = createRoot(el);
      let thrown: unknown = null;
      try {
        await act(async () => {
          root.render(createElement(Probe));
        });
      } catch (error: unknown) {
        thrown = error;
      }
      root.unmount();
      el.remove();
      expect(String((thrown as Error)?.message)).toMatch(/navigated tree/);
    }
  });

  test("Link renders an anchor", () => {
    setupDom("http://localhost/posts");
    const el = createElement(Link, { to: "/about" }, "go");
    expect(el.props.to).toBe("/about");
    expect(el.type).toBe(Link);
  });

  test("Link interpolates params and search", () => {
    setupDom("http://localhost/posts");
    expect(compileHref("/todos/:id", { id: "a b" }, { q: "x y" })).toBe(
      "/todos/a%20b?q=x+y"
    );
  });
});
