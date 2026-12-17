// Island hydration bookkeeping: only registered, non-`never` markers are
// hydrated, once each, and a nested marker owned by an ancestor is skipped.

import { afterEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Window } from "happy-dom";

import { defineIsland, renderIsland } from "./define-island";
import { disposeIslands, hydrateIslands } from "./hydrate";

let happyWindow: Window | undefined;

function setupDom(html: string): void {
  teardownDom();
  happyWindow = new Window({ url: "http://localhost/" });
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
  window.document.body.innerHTML = html;
}

function teardownDom(): void {
  disposeIslands();
  if (happyWindow !== undefined) {
    void happyWindow.happyDOM?.close?.();
    happyWindow = undefined;
  }
}

afterEach(async () => {
  await act(async () => {
    disposeIslands();
  });
  teardownDom();
});

const Counter = defineIsland(
  ({ start }: { start?: number }) =>
    createElement("button", null, String(start ?? 0)),
  { name: "counter", defaultProps: { start: 1 } }
);

describe("hydrateIslands bookkeeping", () => {
  test("counts only registered islands that hydrate", async () => {
    setupDom(`${renderToStaticMarkup(renderIsland(Counter))}
      <div data-kwiva-island="missing" data-kwiva-hydrate="load"></div>
      <div data-kwiva-island="counter" data-kwiva-hydrate="never" data-kwiva-props="{}"></div>`);
    let count = 0;
    await act(async () => {
      count = hydrateIslands({ counter: Counter });
    });
    expect(count).toBe(1);
  });

  test("hydrates each marker once", async () => {
    setupDom(renderToStaticMarkup(renderIsland(Counter)));
    let first = 0;
    await act(async () => {
      first = hydrateIslands({ counter: Counter });
    });
    let second = 0;
    await act(async () => {
      second = hydrateIslands({ counter: Counter });
    });
    expect(first).toBe(1);
    expect(second).toBe(0);
  });

  test("a nested marker owned by an ancestor is not hydrated twice", async () => {
    const Inner = defineIsland(() => createElement("span", null, "inner"), {
      name: "inner",
    });
    const Outer = defineIsland(() => renderIsland(Inner), { name: "outer" });
    setupDom(renderToStaticMarkup(renderIsland(Outer)));
    let count = 0;
    await act(async () => {
      count = hydrateIslands({ outer: Outer, inner: Inner });
    });
    expect(count).toBe(1);
  });

  test("never hydrates an island inside an app-hydrated root", async () => {
    setupDom(
      `<div id="root" data-kwiva-hydrated="app">${renderToStaticMarkup(renderIsland(Counter))}</div>`
    );
    let count = 0;
    await act(async () => {
      count = hydrateIslands({ counter: Counter });
    });
    expect(count).toBe(0);
  });
});
