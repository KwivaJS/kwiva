// M4 client edge: the example bundles for the browser with the real CLI, and
// its own pages hydrate + soft-navigate under happy-dom.

import { afterEach, describe, expect, test } from "bun:test";
import { act } from "react";
import { renderToString } from "react-dom/server";
import { Window } from "happy-dom";

import { buildClientBundle } from "@kwivajs/cli";
import { hydrateApp, type BundledPage } from "@kwivajs/ui";

import { APP_ROOT } from "../src/bootstrap/server";
import { IndexPage } from "../src/ui/pages/index";
import { LoginPage } from "../src/ui/pages/login";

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

describe("client bundle", () => {
  test("builds from the discovered pages with the app's client config", async () => {
    const result = await buildClientBundle(APP_ROOT);
    expect(result.tree.pages).toBeGreaterThanOrEqual(4);
    expect(result.usedDefaultConfig).toBe(false);

    const bundle = await Bun.file(result.outFile).text();
    expect(bundle.length).toBeGreaterThan(0);
    expect(bundle).toContain("hydrateApp");
  });

  test("hydrates the home page and soft-navigates to the login page", async () => {
    const props = { authed: false, todos: [], counts: null };
    setupDom("http://localhost/");
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ component: "/login", url: "/login", props: {} })
      )) as unknown as typeof fetch;

    const pages: BundledPage[] = [
      { pattern: "/", page: IndexPage as never },
      { pattern: "/login", page: LoginPage as never },
    ];

    let unmount: (() => void) | undefined;
    try {
      document.body.innerHTML = `<div id="root">${renderToString(
        IndexPage.render(props)
      )}</div>`;
      (globalThis as Record<string, unknown>).__KWIVA__ = {
        props,
        session: null,
      };

      await act(async () => {
        unmount = hydrateApp({ pages });
      });
      const root = document.getElementById("root");
      expect(root?.textContent).toContain("Todos");
      expect(root?.textContent).toContain("Sign in");

      const anchor = document.querySelector('a[href="/login"]');
      expect(anchor).not.toBeNull();
      await act(async () => {
        anchor?.dispatchEvent(
          new (
            window as unknown as { MouseEvent: typeof MouseEvent }
          ).MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })
        );
        await new Promise((resolve) => setTimeout(resolve, 50));
      });

      expect(window.location.pathname).toBe("/login");
      expect(document.getElementById("root")?.textContent).toContain(
        "Password"
      );
    } finally {
      unmount?.();
      globalThis.fetch = realFetch;
    }
  });
});
