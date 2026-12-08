// Navigation hooks — useSearch must not loop when search is absent.

import { afterEach, describe, expect, test } from "bun:test";
import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { Window } from "happy-dom";

import { definePage } from "../pages/define-page";
import {
  NavigationContext,
  useSearch,
  type NavigationContextValue,
  type Router,
} from "./index";

let happyWindow: Window | undefined;

function setupDom(): void {
  if (happyWindow !== undefined) void happyWindow.happyDOM?.close?.();
  happyWindow = new Window({ url: "http://localhost/x" });
  const window = happyWindow;
  (globalThis as Record<string, unknown>)["window"] = window;
  (globalThis as Record<string, unknown>)["document"] = window.document;
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
}

afterEach(() => {
  if (happyWindow !== undefined) {
    void happyWindow.happyDOM?.close?.();
    happyWindow = undefined;
  }
});

const router: Router = {
  visit: async () => {},
  reload: async () => {},
  back: () => {},
  on: () => () => {},
};

function contextValue(
  overrides: Partial<NavigationContextValue> = {}
): NavigationContextValue {
  return {
    url: "/x",
    component: "/x",
    props: {},
    session: null,
    router,
    ...overrides,
  };
}

async function mountProbe(value: NavigationContextValue): Promise<{
  renders: () => number;
  unmount: () => void;
}> {
  setupDom();
  document.body.innerHTML = '<div id="root"></div>';
  let renders = 0;
  function Probe(): ReactElement {
    renders += 1;
    const search = useSearch();
    return createElement("p", null, JSON.stringify(search));
  }
  const root = createRoot(document.getElementById("root") as HTMLElement);
  await act(async () => {
    root.render(
      createElement(NavigationContext.Provider, { value }, createElement(Probe))
    );
  });
  return { renders: () => renders, unmount: () => root.unmount() };
}

describe("useSearch", () => {
  test("absent search is a stable empty object (no render loop)", async () => {
    const probe = await mountProbe(contextValue());
    // A loop would keep re-rendering until React's update-depth guard throws.
    expect(probe.renders()).toBeLessThan(5);
    await act(async () => {
      probe.unmount();
    });
  });

  test("synchronous validateSearch applies on the first render (no raw flash)", async () => {
    const page = definePage({
      render: () => null,
      validateSearch: {
        "~standard": {
          version: 1,
          vendor: "test",
          validate: (value: unknown) => ({
            value: { q: String((value as { q: string }).q).toUpperCase() },
          }),
        },
      },
    });
    const probe = await mountProbe(
      contextValue({ page: page as never, search: { q: "x" } })
    );
    expect(document.body.textContent).toContain('{"q":"X"}');
    // One render: the async path would re-render after the effect resolves.
    expect(probe.renders()).toBeLessThan(2);
    await act(async () => {
      probe.unmount();
    });
  });

  test("validateSearch runs once for a stable search object", async () => {
    const page = definePage({
      render: () => null,
      validateSearch: {
        "~standard": {
          version: 1,
          vendor: "test",
          validate: (value: unknown) => ({ value }),
        },
      },
    });
    const probe = await mountProbe(
      contextValue({ page: page as never, search: { q: "x" } })
    );
    expect(probe.renders()).toBeLessThan(5);
    await act(async () => {
      probe.unmount();
    });
  });
});
