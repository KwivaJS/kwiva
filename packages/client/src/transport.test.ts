// Native fetch transport: request construction, response decoding, error
// normalization, and the token-refresh adapter.

import { describe, expect, test } from "bun:test";

import { createClient, type CallOptions, type RouteMap } from "./client";
import type { ClientErrorShape } from "./config";
import { ClientRequestError } from "./route-codec";

const ROUTES: RouteMap = {
  "ItemsController.get": { method: "GET", path: "/items/:id" },
  "ItemsController.list": { method: "GET", path: "/items" },
  "ItemsController.create": { method: "POST", path: "/items" },
  "ItemsController.remove": { method: "DELETE", path: "/items/:id" },
  "ItemsController.empty": { method: "GET", path: "/empty" },
  "ItemsController.text": { method: "GET", path: "/text" },
};

type FetchImpl = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

interface Captured {
  url: string;
  init: RequestInit;
}

function first<T>(values: readonly T[]): T {
  const value = values[0];
  if (value === undefined) throw new Error("expected at least one value");
  return value;
}

function captureFetch(
  respond: (url: string, init: RequestInit) => Response,
  captured: Captured[] = []
): typeof fetch {
  const fetcher: FetchImpl = (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    captured.push({ url, init: init ?? {} });
    return Promise.resolve(respond(url, init ?? {}));
  };
  return fetcher as typeof fetch;
}

interface ItemsClient {
  ItemsController: {
    get(
      args: { params: Record<string, string>; body?: unknown },
      opts?: CallOptions
    ): Promise<unknown>;
    list(
      args?: { query?: Record<string, unknown> },
      opts?: CallOptions
    ): Promise<unknown>;
    create(args: { body: unknown }, opts?: CallOptions): Promise<unknown>;
    remove(
      args: { params: { id: string }; body?: unknown },
      opts?: CallOptions
    ): Promise<unknown>;
    empty(args?: Record<string, unknown>): Promise<unknown>;
    text(args?: Record<string, unknown>): Promise<unknown>;
  };
}

function asItems(value: unknown): ItemsClient {
  return value as ItemsClient;
}

describe("fetch transport", () => {
  test("JSON round-trip sends method, url, body and content-type", async () => {
    const captured: Captured[] = [];
    const items = asItems(
      createClient({
        baseUrl: "http://api.test/",
        routes: ROUTES,
        fetch: captureFetch(
          () => Response.json({ id: "1", ok: true }),
          captured
        ),
      })
    );

    const result = await items.ItemsController.create({
      body: { title: "Hi" },
    });

    expect(result).toEqual({ id: "1", ok: true });
    const { url, init } = first(captured);
    expect(url).toBe("http://api.test/items");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ title: "Hi" }));
    expect(new Headers(init.headers).get("content-type")).toBe(
      "application/json"
    );
  });

  test("GET never sends a body or a content-type", async () => {
    const captured: Captured[] = [];
    const items = asItems(
      createClient({
        baseUrl: "http://api.test",
        routes: ROUTES,
        fetch: captureFetch(() => Response.json({ id: "7" }), captured),
      })
    );

    await items.ItemsController.get({
      params: { id: "7" },
      body: { ignored: true },
    });

    const { init } = first(captured);
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).get("content-type")).toBeNull();
  });

  test("text responses resolve as text", async () => {
    const items = asItems(
      createClient({
        baseUrl: "http://api.test",
        routes: ROUTES,
        fetch: captureFetch(
          () =>
            new Response("plain text", {
              headers: { "content-type": "text/plain" },
            })
        ),
      })
    );

    expect(await items.ItemsController.text()).toBe("plain text");
  });

  test("204 and empty 200 bodies resolve to undefined", async () => {
    const noContent = asItems(
      createClient({
        baseUrl: "http://api.test",
        routes: ROUTES,
        fetch: captureFetch(() => new Response(null, { status: 204 })),
      })
    );
    const empty = asItems(
      createClient({
        baseUrl: "http://api.test",
        routes: ROUTES,
        fetch: captureFetch(() => new Response("")),
      })
    );

    expect(await noContent.ItemsController.empty()).toBeUndefined();
    expect(await empty.ItemsController.empty()).toBeUndefined();
  });

  test("non-OK responses normalize, observe, then throw", async () => {
    const seen: ClientErrorShape[] = [];
    const items = asItems(
      createClient({
        baseUrl: "http://api.test",
        routes: ROUTES,
        fetch: captureFetch(() =>
          Response.json(
            {
              error: {
                code: "NOT_FOUND",
                message: "gone",
                requestId: "r1",
                fields: { id: ["bad"] },
              },
            },
            { status: 404 }
          )
        ),
        onError: (failure) => seen.push(failure),
      })
    );

    const failure = (await items.ItemsController.get({
      params: { id: "1" },
    }).catch((error: unknown) => error)) as ClientRequestError;

    expect(failure).toBeInstanceOf(ClientRequestError);
    expect(failure).toMatchObject({
      code: "NOT_FOUND",
      message: "gone",
      status: 404,
      requestId: "r1",
      fields: { id: ["bad"] },
    });
    expect(seen).toEqual([failure]);
  });

  test("a throwing observer never replaces the failure", async () => {
    const items = asItems(
      createClient({
        baseUrl: "http://api.test",
        routes: ROUTES,
        fetch: captureFetch(() =>
          Response.json(
            { error: { code: "CONFLICT", message: "duplicate" } },
            { status: 409 }
          )
        ),
        onError: () => {
          throw new Error("observer boom");
        },
      })
    );

    const failure = (await items.ItemsController.create({ body: {} }).catch(
      (error: unknown) => error
    )) as ClientRequestError;

    expect(failure).toBeInstanceOf(ClientRequestError);
    expect(failure.code).toBe("CONFLICT");
    expect(failure.message).toBe("duplicate");
  });

  test("config headers merge under per-call headers", async () => {
    const captured: Captured[] = [];
    const items = asItems(
      createClient({
        baseUrl: "http://api.test",
        routes: ROUTES,
        headers: { "x-base": "1", "x-over": "base" },
        fetch: captureFetch(() => Response.json({}), captured),
      })
    );

    await items.ItemsController.get(
      { params: { id: "1" } },
      { headers: { "x-over": "call", "x-call": "2" } }
    );

    const headers = new Headers(first(captured).init.headers);
    expect(headers.get("x-base")).toBe("1");
    expect(headers.get("x-over")).toBe("call");
    expect(headers.get("x-call")).toBe("2");
  });

  test("headers may be a function evaluated per call", async () => {
    const captured: Captured[] = [];
    let calls = 0;
    const items = asItems(
      createClient({
        baseUrl: "http://api.test",
        routes: ROUTES,
        headers: () => ({ "x-token": `t${String(++calls)}` }),
        fetch: captureFetch(() => Response.json({}), captured),
      })
    );

    await items.ItemsController.get({ params: { id: "1" } });
    await items.ItemsController.get({ params: { id: "2" } });

    expect(new Headers(captured[0]?.init.headers).get("x-token")).toBe("t1");
    expect(new Headers(captured[1]?.init.headers).get("x-token")).toBe("t2");
  });

  test("args query merges with opts query (override and delete)", async () => {
    const captured: Captured[] = [];
    const items = asItems(
      createClient({
        baseUrl: "http://api.test",
        routes: ROUTES,
        fetch: captureFetch(() => Response.json([]), captured),
      })
    );

    await items.ItemsController.list(
      { query: { page: 1, keep: "a", drop: "x" } },
      { query: { page: 2, drop: undefined } }
    );

    const url = new URL(first(captured).url);
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.get("keep")).toBe("a");
    expect(url.searchParams.has("drop")).toBe(false);
  });

  test("path params are enforced before any request", async () => {
    const captured: Captured[] = [];
    const items = asItems(
      createClient({
        baseUrl: "http://api.test",
        routes: ROUTES,
        fetch: captureFetch(() => Response.json({}), captured),
      })
    );

    await expect(
      items.ItemsController.get({ params: {} })
    ).rejects.toMatchObject({ code: "VALIDATION", status: 0 });
    expect(captured).toHaveLength(0);
  });

  test("an in-process instance handles the request without fetch", async () => {
    const requests: Request[] = [];
    let fetched = false;
    const items = asItems(
      createClient({
        baseUrl: "http://api.test",
        routes: ROUTES,
        instance: {
          handle: async (request) => {
            requests.push(request);
            return Response.json({ path: new URL(request.url).pathname });
          },
        },
        fetch: (() => {
          fetched = true;
          return Promise.resolve(new Response());
        }) as unknown as typeof fetch,
      })
    );

    expect(await items.ItemsController.get({ params: { id: "42" } })).toEqual({
      path: "/items/42",
    });
    expect(fetched).toBe(false);
    const request = first(requests);
    expect(request.method).toBe("GET");
    expect(new URL(request.url).pathname).toBe("/items/42");
  });

  test("the token-refresh adapter wraps the configured fetch", async () => {
    const seen: Array<string | null> = [];
    let calls = 0;
    const inner: FetchImpl = (input, init) => {
      const request =
        input instanceof Request ? input : new Request(input, init);
      seen.push(request.headers.get("authorization"));
      calls += 1;
      return Promise.resolve(
        calls === 1
          ? new Response("unauthorized", { status: 401 })
          : Response.json({ ok: true })
      );
    };
    const items = asItems(
      createClient({
        baseUrl: "http://api.test",
        routes: ROUTES,
        fetch: inner as typeof fetch,
        tokenRefresh: { refresh: () => "fresh" },
      })
    );

    expect(await items.ItemsController.get({ params: { id: "1" } })).toEqual({
      ok: true,
    });
    expect(seen).toEqual([null, "Bearer fresh"]);
  });
});
