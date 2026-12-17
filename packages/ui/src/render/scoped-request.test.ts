import { describe, expect, test } from "bun:test";

import type { HttpContext } from "@kwivajs/http";

import { scopedRequest } from "./scoped-request";

/** A context shaped like the engine's: members live on the prototype. */
function engineLikeContext(): HttpContext {
  const prototype = {
    get headers(): Record<string, string | undefined> {
      return { accept: "text/html" };
    },
    get cookies(): Record<string, string | undefined> {
      return { session: "abc" };
    },
    json(data: unknown): Response {
      return Response.json(data);
    },
    redirect(path: string): Response {
      return new Response(null, { status: 302, headers: { location: path } });
    },
  };
  const own = {
    request: new Request("http://localhost/tickets"),
    params: {},
    query: {},
    body: undefined,
    input: { params: {}, query: {}, body: null },
    store: {},
    bound: {},
    session: null,
    user: null,
    ip: "127.0.0.1",
    context: {} as HttpContext["context"],
    header: (): void => undefined,
    setHeaders: (): void => undefined,
  };
  return Object.assign(Object.create(prototype), own) as HttpContext;
}

describe("scopedRequest", () => {
  test("keeps prototype-provided context members", () => {
    const { ctx } = scopedRequest(engineLikeContext());
    expect(ctx.headers["accept"]).toBe("text/html");
    expect(ctx.cookies["session"]).toBe("abc");
    expect(ctx.json({ ok: true })).toBeInstanceOf(Response);
    expect(ctx.redirect("/login").status).toBe(302);
  });

  test("captures staged headers and applies them to the response", () => {
    const { ctx, apply } = scopedRequest(engineLikeContext());
    ctx.header("x-request-id", "r-1");
    ctx.setHeaders({ vary: "Accept" });
    ctx.header("vary", "Cookie");
    const response = apply(new Response("body"));
    expect(response.headers.get("x-request-id")).toBe("r-1");
    // vary accumulates instead of overwriting.
    expect(response.headers.get("vary")).toBe("Accept, Cookie");
  });
});
