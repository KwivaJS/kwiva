// useSession — React act() tests against stubbed fetch (JSX-free so no
// tsconfig jsx mode is needed; .test.ts files stay outside the engine seal).

import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import type { Session, User } from "@kwiva/core";

import { useSession, type UseSessionResult } from "./use-session";

try {
  await GlobalRegistrator.register();
} catch {
  // Sibling test files share the bun:test module registry — happy-dom may
  // already be registered (same guard as use-can.test.ts).
}
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const USER: User = { id: "u1", email: "ada@example.com" };
const SESSION: Session = { id: "s1", userId: "u1", expiresAt: 9_999_999_999 };

let fetchCalls: Array<{ url: string; init?: RequestInit }> = [];
let nextResponse: { status: number; body: unknown } = { status: 200, body: {} };
let failFetch = false;

globalThis.fetch = (async (
  url: string,
  init?: RequestInit
): Promise<Response> => {
  fetchCalls.push({ url, init });
  if (failFetch) throw new Error("network down");
  return new Response(JSON.stringify(nextResponse.body), {
    status: nextResponse.status,
    headers: { "content-type": "application/json" },
  });
}) as typeof fetch;

function Probe(): ReturnType<typeof createElement> {
  const { user, isLoading } = useSession("/session");
  if (isLoading) return createElement("p", null, "loading");
  return createElement("p", null, user ? `hello ${user.id}` : "signed out");
}

let roots: Root[] = [];

async function renderProbe(): Promise<string> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(createElement(Probe));
  });
  return container.textContent ?? "";
}

afterEach(async () => {
  for (const root of roots) {
    await act(async () => {
      root.unmount();
    });
  }
  roots = [];
  fetchCalls = [];
  failFetch = false;
  nextResponse = { status: 200, body: {} };
  document.body.innerHTML = "";
});

describe("useSession", () => {
  test("loads the session and sends cookies", async () => {
    nextResponse = { status: 200, body: { user: USER, session: SESSION } };
    expect(await renderProbe()).toBe("hello u1");
    expect(fetchCalls.length).toBe(1);
    expect(fetchCalls[0]?.url).toBe("/session");
    expect(fetchCalls[0]?.init?.credentials).toBe("include");
  });

  test("401 resolves to signed-out", async () => {
    nextResponse = { status: 401, body: { error: { code: "UNAUTHORIZED" } } };
    expect(await renderProbe()).toBe("signed out");
  });

  test("network failure resolves to signed-out", async () => {
    failFetch = true;
    expect(await renderProbe()).toBe("signed out");
  });

  test("refresh() re-fetches and updates state", async () => {
    let latest: UseSessionResult | undefined;
    function Capture(): ReturnType<typeof createElement> {
      latest = useSession("/session");
      return createElement("p", null, latest.user?.id ?? "none");
    }
    nextResponse = { status: 200, body: { user: USER, session: SESSION } };
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    roots.push(root);
    await act(async () => {
      root.render(createElement(Capture));
    });
    expect(container.textContent).toBe("u1");

    nextResponse = {
      status: 200,
      body: { user: { id: "u2" }, session: SESSION },
    };
    await act(async () => {
      await latest?.refresh();
    });
    expect(container.textContent).toBe("u2");
    expect(fetchCalls.length).toBe(2);
  });
});
