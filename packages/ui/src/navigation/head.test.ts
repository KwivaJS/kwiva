// Soft visits apply the full resolved page head to the live document.

import { afterEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { Window } from "happy-dom";

import { definePage } from "../pages/define-page";
import { hydrateApp, invalidateRoute, Link, type BundledPage } from "./index";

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
  invalidateRoute();
  teardownDom();
});

const PAGES: BundledPage[] = [
  {
    pattern: "/posts",
    page: definePage({
      render: () =>
        createElement("div", null, createElement(Link, { to: "/about" }, "go")),
    }) as never,
  },
  {
    pattern: "/about",
    page: definePage({
      render: () => createElement("p", null, "about"),
    }) as never,
  },
];

describe("applyHead on soft visits", () => {
  test("applies title, meta, link, canonical, robots and JSON-LD", async () => {
    setupDom("http://localhost/posts");
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          component: "/about",
          url: "/about",
          props: {},
          pattern: "/about",
          head: {
            title: "About us",
            meta: [
              { name: "description", content: "hello" },
              { property: "og:title", content: "OG" },
            ],
            link: [
              { rel: "stylesheet", href: "/about.css" },
              { rel: "prefetch", href: "javascript:alert(1)" },
            ],
            canonical: "https://example.com/about",
            robots: "noindex",
            jsonLd: { "@type": "Article", name: "</script>" },
          },
        })
      )) as unknown as typeof fetch;
    try {
      document.head.innerHTML =
        '<title>Old</title><meta name="description" content="old"><link rel="canonical" href="https://example.com/old">';
      document.body.innerHTML =
        '<div id="root"><div><a href="/about">go</a></div></div>';
      (globalThis as Record<string, unknown>).__KWIVA__ = {
        props: {},
        session: null,
        url: "/posts",
      };
      let unmount: (() => void) | undefined;
      await act(async () => {
        unmount = hydrateApp({ pages: PAGES });
      });
      const anchor = document.querySelector('a[href="/about"]');
      expect(anchor).not.toBeNull();
      await act(async () => {
        anchor?.dispatchEvent(
          new (
            window as unknown as { MouseEvent: typeof MouseEvent }
          ).MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })
        );
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      expect(document.title).toBe("About us");
      expect(
        document.head
          .querySelector('meta[name="description"]')
          ?.getAttribute("content")
      ).toBe("hello");
      expect(
        document.head
          .querySelector('meta[property="og:title"]')
          ?.getAttribute("content")
      ).toBe("OG");
      expect(
        document.head.querySelector('link[rel="stylesheet"][href="/about.css"]')
      ).not.toBeNull();
      expect(
        document.head
          .querySelector('link[rel="canonical"]')
          ?.getAttribute("href")
      ).toBe("https://example.com/about");
      expect(
        document.head
          .querySelector('meta[name="robots"]')
          ?.getAttribute("content")
      ).toBe("noindex");
      expect(
        document.head.querySelector('script[type="application/ld+json"]')
          ?.textContent
      ).toContain("\\u003c/script>");
      expect(
        document.head.querySelector('link[href="javascript:alert(1)"]')
      ).toBeNull();
      await act(async () => {
        unmount?.();
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
