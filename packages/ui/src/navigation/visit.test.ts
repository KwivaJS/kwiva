// createVisit — pending boundary publishing and loaderDeps cache hits.

import { afterEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { Window } from "happy-dom";

import { definePage } from "../pages/define-page";
import {
  invalidateRoute,
  RouterEvents,
  type BundledPage,
  type PageState,
} from "./index";
import { createVisit, type VisitRuntime } from "./visit";

let happyWindow: Window | undefined;

function setupDom(): void {
  if (happyWindow !== undefined) void happyWindow.happyDOM?.close?.();
  happyWindow = new Window({ url: "http://localhost/start" });
  const window = happyWindow;
  (globalThis as Record<string, unknown>)["window"] = window;
  (globalThis as Record<string, unknown>)["document"] = window.document;
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  invalidateRoute();
}

afterEach(() => {
  invalidateRoute();
});

function envelope(url: string): Response {
  return Response.json({
    version: 2,
    status: 200,
    url,
    routeId: "page",
    pattern: url.split("?")[0],
    component: url.split("?")[0],
    params: {},
    search: {},
    head: {},
    props: {},
    matches: [{ id: "page", data: {} }],
  });
}

function runtime(pages: BundledPage[], states: PageState[]): VisitRuntime {
  let current: PageState = {
    url: "/start",
    component: "/start",
    props: {},
    session: null,
  };
  return {
    pages,
    events: new RouterEvents(),
    current: () => current,
    onState: (state) => {
      current = state;
      states.push(state);
    },
    blockers: () => new Set(),
  };
}

describe("createVisit pending boundary", () => {
  test("publishes pendingComponent after pendingMs on slow visits", async () => {
    setupDom();
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
      await new Promise((done) => setTimeout(done, 30));
      return envelope(String(input));
    }) as unknown as typeof fetch;
    try {
      const page = definePage({
        pendingMs: 1,
        pendingComponent: () => createElement("p", null, "loading"),
        render: () => createElement("p", null, "slow"),
      });
      const states: PageState[] = [];
      const visit = createVisit(
        runtime([{ pattern: "/slow", page } as BundledPage], states)
      );
      await visit("/slow");
      const pending = states.filter((state) => state.boundary === "pending");
      expect(pending.length).toBe(1);
      expect(pending[0]?.url).toBe("/slow");
      expect(states.at(-1)?.boundary).toBeUndefined();
      expect(states.at(-1)?.url).toBe("/slow");
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("no pending state without a pendingComponent", async () => {
    setupDom();
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
      await new Promise((done) => setTimeout(done, 10));
      return envelope(String(input));
    }) as unknown as typeof fetch;
    try {
      const page = definePage({
        pendingMs: 1,
        render: () => createElement("p", null, "plain"),
      });
      const states: PageState[] = [];
      const visit = createVisit(
        runtime([{ pattern: "/plain", page } as BundledPage], states)
      );
      await visit("/plain");
      expect(states.some((state) => state.boundary === "pending")).toBe(false);
      expect(states.at(-1)?.url).toBe("/plain");
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("loaderDeps reuse the cache across irrelevant search changes", async () => {
    setupDom();
    const realFetch = globalThis.fetch;
    const fetched: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      fetched.push(String(input));
      return envelope(String(input));
    }) as unknown as typeof fetch;
    try {
      const page = definePage({
        loaderDeps: ({ search }) => ({ q: search["q"] }),
        render: () => createElement("p", null, "deps"),
      });
      const states: PageState[] = [];
      const visit = createVisit(
        runtime([{ pattern: "/deps", page } as BundledPage], states)
      );
      await visit("/deps?q=a&page=1");
      await visit("/deps?q=a&page=2");
      expect(fetched).toEqual(["/deps?q=a&page=1"]);
      await visit("/deps?q=b&page=1");
      expect(fetched).toEqual(["/deps?q=a&page=1", "/deps?q=b&page=1"]);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("a fresh envelope refreshes the session identity", async () => {
    setupDom();
    const realFetch = globalThis.fetch;
    const session = { id: "s1", userId: "u1", expiresAt: 1 };
    globalThis.fetch = (async (input: string | URL | Request) =>
      Response.json({
        ...(await envelope(String(input)).json()),
        session,
      })) as unknown as typeof fetch;
    try {
      const page = definePage({
        render: () => createElement("p", null, "session"),
      });
      const states: PageState[] = [];
      const visit = createVisit(
        runtime([{ pattern: "/session", page } as BundledPage], states)
      );
      await visit("/session");
      expect(states.at(-1)?.session).toEqual(session);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
