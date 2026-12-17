// V3 router runtime — cache dedupe, abort, out-of-order visits, history restore.

import { afterEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { Window } from "happy-dom";

import { definePage } from "../pages/define-page";
import {
  dedupeRouteFetch,
  hydrateApp,
  invalidateRoute,
  Link,
  parseSeed,
  readRouteCache,
  routeCacheKey,
  RouterEvents,
  scopeRouteCache,
  useBlocker,
  writeRouteCache,
  type BundledPage,
  type RoutePath,
} from "./index";

let happyWindow: Window | undefined;

function setupDom(url: string): void {
  teardownDom();
  happyWindow = new Window({ url });
  const window = happyWindow;
  for (const key of Object.getOwnPropertyNames(window)) {
    if (key === "fetch" || key in globalThis) continue;
    (globalThis as Record<string, unknown>)[key] = (
      window as unknown as Record<string, unknown>
    )[key];
  }
  (globalThis as Record<string, unknown>)["window"] = window;
  (globalThis as Record<string, unknown>)["document"] = window.document;
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  invalidateRoute();
  document.body.innerHTML =
    '<div id="root"><div><p>start:Ready</p><a href="/pending">/pending</a><a href="/fast">/fast</a><a href="/missing">/missing</a><a href="/redirect">/redirect</a><a href="/guarded">/guarded</a></div></div>';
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

function envelope(component: string, url: string, title: string): Response {
  return new Response(
    JSON.stringify({ component, url, props: { title }, pattern: component }),
    { status: 200 }
  );
}

function page(
  label: string,
  links: ReadonlyArray<RoutePath> = []
): BundledPage {
  const definition = definePage({
    render: ({ title }: { title: string }) =>
      createElement(
        "div",
        null,
        createElement("p", null, `${label}:${title}`),
        ...links.map((to) => createElement(Link, { key: to, to }, to))
      ),
  });
  return { pattern: `/${label}`, page: definition as never };
}

const START = page("start", [
  "/pending",
  "/fast",
  "/missing",
  "/redirect",
  "/guarded" as RoutePath,
]);
const NOT_FOUND: BundledPage = {
  pattern: "/404",
  page: definePage({
    render: () => createElement("p", null, "missing"),
    notFoundComponent: () => createElement("p", null, "not-found-boundary"),
  }) as never,
};
const PAGES: BundledPage[] = [
  START,
  page("pending"),
  page("fast"),
  page("about"),
  NOT_FOUND,
  {
    pattern: "/guarded",
    page: definePage({
      render: () => {
        useBlocker(() => true);
        return createElement("p", null, "guarded");
      },
    }) as never,
  },
];

function seed(): void {
  (globalThis as Record<string, unknown>).__KWIVA__ = {
    props: { title: "Ready" },
    session: null,
    url: "/start",
  };
}

async function click(to: string): Promise<void> {
  const anchor = document.querySelector(`a[href="${to}"]`);
  expect(anchor).not.toBeNull();
  await act(async () => {
    anchor?.dispatchEvent(
      new (window as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent(
        "click",
        { bubbles: true, cancelable: true, button: 0 }
      )
    );
  });
}

describe("route cache", () => {
  test("dedupes in-flight loads and invalidates by URL", async () => {
    let calls = 0;
    let resolve!: (value: number) => void;
    const loader = (): Promise<number> => {
      calls += 1;
      return new Promise((done) => {
        resolve = done;
      });
    };
    const first = dedupeRouteFetch("/dedupe", loader);
    const second = dedupeRouteFetch("/dedupe", loader);
    expect(calls).toBe(1);
    resolve(42);
    expect(await first).toBe(42);
    expect(await second).toBe(42);
    expect(readRouteCache("/dedupe")?.data).toBe(42);
    invalidateRoute("/dedupe");
    expect(readRouteCache("/dedupe")).toBeUndefined();
    writeRouteCache("/manual", { ok: true });
    invalidateRoute();
    expect(readRouteCache("/manual")).toBeUndefined();
  });

  test("entries are scoped by auth identity", () => {
    try {
      scopeRouteCache("user-a");
      writeRouteCache("/private", { secret: "a" });
      expect(readRouteCache("/private")?.data).toEqual({ secret: "a" });
      scopeRouteCache("user-b");
      expect(readRouteCache("/private")).toBeUndefined();
      scopeRouteCache("user-a");
      expect(readRouteCache("/private")).toBeUndefined();
    } finally {
      scopeRouteCache(null);
    }
  });

  test("search order does not partition the cache", async () => {
    writeRouteCache("/sorted?b=2&a=1", { ok: true });
    expect(readRouteCache("/sorted?a=1&b=2")?.data).toEqual({ ok: true });
    expect(routeCacheKey("/x?b=2&a=1")).toBe(routeCacheKey("/x?a=1&b=2"));
    invalidateRoute("/sorted?a=1&b=2");
    expect(readRouteCache("/sorted?b=2&a=1")).toBeUndefined();
  });

  test("gcTime collects entries even inside the stale window", () => {
    writeRouteCache("/gc", { ok: true }, { gcTime: 1_000 });
    const at = Date.now();
    expect(readRouteCache("/gc", 60_000, at)?.data).toEqual({ ok: true });
    expect(readRouteCache("/gc", 60_000, at + 1_000)).toBeUndefined();
  });

  test("loaderDeps partition entries independently of the URL", async () => {
    const options = { deps: { q: "x" } };
    writeRouteCache("/deps?q=x&page=1", { page: "deps" }, options);
    expect(
      readRouteCache("/deps?q=x&page=1", undefined, Date.now(), options.deps)
        ?.data
    ).toEqual({
      page: "deps",
    });
    expect(readRouteCache("/deps?q=x&page=1")).toBeUndefined();
    const first = await dedupeRouteFetch(
      "/deps-fetch",
      async () => "with-deps",
      {
        deps: [1, 2],
      }
    );
    expect(first).toBe("with-deps");
    expect(
      readRouteCache("/deps-fetch", undefined, Date.now(), [1, 2])?.data
    ).toBe("with-deps");
    expect(
      readRouteCache("/deps-fetch", undefined, Date.now(), [2, 1])
    ).toBeUndefined();
    invalidateRoute("/deps-fetch", [1, 2]);
    expect(
      readRouteCache("/deps-fetch", undefined, Date.now(), [1, 2])
    ).toBeUndefined();
  });

  test("an in-flight load from the previous identity cannot leak", async () => {
    try {
      scopeRouteCache("user-a");
      let release!: (value: string) => void;
      const pending = dedupeRouteFetch(
        "/secret",
        () =>
          new Promise<string>((done) => {
            release = done;
          })
      );
      scopeRouteCache("user-b");
      release("a-data");
      await pending;
      expect(readRouteCache("/secret")).toBeUndefined();
    } finally {
      scopeRouteCache(null);
    }
  });
});

describe("visit sequencing", () => {
  test("a slow earlier visit cannot overwrite a later one", async () => {
    setupDom("http://localhost/start");
    seed();
    const realFetch = globalThis.fetch;
    let release!: () => void;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith("/pending")) {
        return new Promise<Response>((done) => {
          release = () => done(envelope("/pending", "/pending", "Slow"));
        });
      }
      return envelope("/fast", "/fast", "Fast");
    }) as unknown as typeof fetch;
    let unmount: (() => void) | undefined;
    try {
      await act(async () => {
        unmount = hydrateApp({ pages: PAGES });
      });
      await click("/pending");
      await click("/fast");
      expect(document.getElementById("root")?.textContent).toContain(
        "fast:Fast"
      );
      release();
      await act(async () => {
        await new Promise((done) => setTimeout(done, 10));
      });
      expect(document.getElementById("root")?.textContent).toContain(
        "fast:Fast"
      );
      expect(
        (window.history.state as { __kwiva?: { url?: string } }).__kwiva?.url
      ).toBe("/fast");
      await act(async () => {
        unmount?.();
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("an aborted visit emits abort and never full-reloads", async () => {
    setupDom("http://localhost/start");
    seed();
    const realFetch = globalThis.fetch;
    const events = new RouterEvents();
    const seen: string[] = [];
    for (const name of ["abort", "error", "finish"] as const) {
      events.on(name, () => seen.push(name));
    }
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit
    ) => {
      const url = String(input);
      if (url.endsWith("/pending")) {
        return new Promise<Response>((_done, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }
      return envelope("/fast", "/fast", "Fast");
    }) as unknown as typeof fetch;
    let unmount: (() => void) | undefined;
    try {
      await act(async () => {
        unmount = hydrateApp({ pages: PAGES, events });
      });
      await click("/pending");
      await click("/fast");
      expect(seen).toContain("abort");
      expect(seen).not.toContain("error");
      expect(document.getElementById("root")?.textContent).toContain(
        "fast:Fast"
      );
      await act(async () => {
        unmount?.();
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("history restore", () => {
  test("popstate restores a snapshot with zero network calls", async () => {
    setupDom("http://localhost/start");
    seed();
    const realFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return envelope("/fast", "/fast", "Fast");
    }) as unknown as typeof fetch;
    const events = new RouterEvents();
    const restored: string[] = [];
    events.on("restore", ({ url }) => restored.push(url));
    let unmount: (() => void) | undefined;
    try {
      await act(async () => {
        unmount = hydrateApp({ pages: PAGES, events });
      });
      window.history.replaceState(
        {
          __kwiva: {
            version: 1,
            url: "/start",
            pattern: "/start",
            data: { title: "Restored" },
          },
        },
        "",
        "/start"
      );
      await act(async () => {
        window.dispatchEvent(
          new (window as unknown as { Event: typeof Event }).Event("popstate")
        );
      });
      expect(calls).toBe(0);
      expect(restored).toEqual(["/start"]);
      expect(document.getElementById("root")?.textContent).toContain(
        "start:Restored"
      );
      await act(async () => {
        unmount?.();
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("an active blocker prevents a popstate restore", async () => {
    setupDom("http://localhost/start");
    seed();
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) =>
      envelope(
        "/guarded",
        String(input),
        "Guarded"
      )) as unknown as typeof fetch;
    const events = new RouterEvents();
    const blocked: string[] = [];
    events.on("blocked", ({ url }) => blocked.push(url));
    let unmount: (() => void) | undefined;
    try {
      await act(async () => {
        unmount = hydrateApp({ pages: PAGES, events });
      });
      await click("/guarded");
      expect(document.getElementById("root")?.textContent).toContain("guarded");
      // A foreign entry without an index: the blocker must still be consulted.
      window.history.replaceState(
        {
          __kwiva: {
            version: 1,
            url: "/start",
            pattern: "/start",
            data: { title: "Restored" },
          },
        },
        "",
        "/start"
      );
      await act(async () => {
        window.dispatchEvent(
          new (window as unknown as { Event: typeof Event }).Event("popstate")
        );
      });
      expect(blocked).toEqual(["/start"]);
      expect(document.getElementById("root")?.textContent).toContain("guarded");
      expect(document.getElementById("root")?.textContent).not.toContain(
        "start:Restored"
      );
      await act(async () => {
        unmount?.();
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("seed validation", () => {
  test("rejects unsupported versions and malformed fields", () => {
    expect(() => parseSeed({ version: 99, props: {}, session: null })).toThrow(
      /seed version/
    );
    expect(() =>
      parseSeed({ version: 2, props: {}, session: null, matches: "nope" })
    ).toThrow(/matches/);
    expect(() => parseSeed({ props: {}, session: null, url: 7 })).toThrow(
      /url/
    );
    expect(() => parseSeed("not a seed")).toThrow(/invalid seed/);
  });

  test("accepts legacy and v2 seeds", () => {
    expect(parseSeed({ props: { a: 1 }, session: null }).props).toEqual({
      a: 1,
    });
    expect(
      parseSeed({ version: 2, props: {}, session: null, matches: { p: {} } })
        .version
    ).toBe(2);
  });
});

describe("envelope v2", () => {
  test("404 renders the nearest boundary instead of reloading", async () => {
    setupDom("http://localhost/start");
    seed();
    const realFetch = globalThis.fetch;
    const events = new RouterEvents();
    const errors: string[] = [];
    events.on("error", ({ url }) => errors.push(url));
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          version: 2,
          status: 404,
          url: "/missing",
          routeId: "notFound",
          pattern: "/404",
          params: {},
          search: {},
          head: {},
          matches: [{ id: "notFound", boundary: "notFound" }],
        }),
        { status: 404 }
      )) as unknown as typeof fetch;
    let unmount: (() => void) | undefined;
    try {
      await act(async () => {
        unmount = hydrateApp({ pages: PAGES, events });
      });
      await click("/missing");
      expect(document.getElementById("root")?.textContent).toContain(
        "not-found-boundary"
      );
      expect(errors).toEqual([]);
      await act(async () => {
        unmount?.();
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("302 follows the redirect URL", async () => {
    setupDom("http://localhost/start");
    seed();
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) =>
      String(input).endsWith("/redirect")
        ? new Response(
            JSON.stringify({
              version: 2,
              status: 302,
              url: "/redirect",
              routeId: "start",
              pattern: "/start",
              params: {},
              search: {},
              head: {},
              matches: [],
              redirect: "/fast",
            }),
            { status: 302 }
          )
        : envelope("/fast", "/fast", "Fast")) as unknown as typeof fetch;
    let unmount: (() => void) | undefined;
    try {
      await act(async () => {
        unmount = hydrateApp({ pages: PAGES });
      });
      await click("/redirect");
      expect(document.getElementById("root")?.textContent).toContain(
        "fast:Fast"
      );
      expect(window.location.pathname).toBe("/fast");
      await act(async () => {
        unmount?.();
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
