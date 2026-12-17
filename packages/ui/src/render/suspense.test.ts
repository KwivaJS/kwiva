// Boundary primitives: ErrorBoundary catches client render errors and
// StreamBoundary keeps Suspense outside it.

import { afterEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Window } from "happy-dom";

import { ErrorBoundary, StreamBoundary } from "./suspense";

let happyWindow: Window | undefined;
let root: Root | undefined;

function setupDom(): void {
  happyWindow = new Window({ url: "http://localhost/" });
  const window = happyWindow;
  (globalThis as Record<string, unknown>)["window"] = window;
  (globalThis as Record<string, unknown>)["document"] = window.document;
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  window.document.body.innerHTML = '<div id="root"></div>';
}

function mount(): Root {
  const container = document.getElementById("root");
  if (container === null) throw new Error("missing #root");
  const mounted = createRoot(container, { onCaughtError: () => {} });
  root = mounted;
  return mounted;
}

afterEach(async () => {
  const mounted = root;
  root = undefined;
  if (mounted !== undefined) {
    await act(async () => {
      mounted.unmount();
    });
  }
  if (happyWindow !== undefined) {
    void happyWindow.happyDOM?.close?.();
    happyWindow = undefined;
  }
});

function Boom(): never {
  throw new Error("boom-client");
}

describe("ErrorBoundary", () => {
  test("catches a throwing child and renders the fallback", async () => {
    setupDom();
    const mounted = mount();
    await act(async () => {
      mounted.render(
        createElement(ErrorBoundary, {
          fallback: createElement("p", null, "boundary-fallback"),
          children: createElement(Boom),
        })
      );
    });
    expect(document.body.textContent).toContain("boundary-fallback");
  });

  test("render-prop fallback receives the error and a reset", async () => {
    setupDom();
    const mounted = mount();
    let seen: unknown;
    await act(async () => {
      mounted.render(
        createElement(ErrorBoundary, {
          fallback: (error: unknown, reset: () => void) => {
            seen = error;
            return createElement(
              "button",
              { type: "button", onClick: reset },
              "retry"
            );
          },
          children: createElement(Boom),
        })
      );
    });
    expect(seen).toBeInstanceOf(Error);
    expect(document.body.textContent).toContain("retry");
  });

  test("StreamBoundary renders the error fallback after the retry", async () => {
    setupDom();
    const mounted = mount();
    await act(async () => {
      mounted.render(
        createElement(StreamBoundary, {
          fallback: createElement("p", null, "loading"),
          errorFallback: createElement("p", null, "stream-error"),
          children: createElement(Boom),
        })
      );
    });
    expect(document.body.textContent).toContain("stream-error");
  });
});
