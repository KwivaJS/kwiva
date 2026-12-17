// In-process server fetch: install, round-trip, replace, reset.

import { afterEach, describe, expect, test } from "bun:test";
import { KwivaError } from "@kwivajs/core";

import {
  installServerFetch,
  resetServerFetch,
  serverFetch,
} from "./server-fetch";

afterEach(() => resetServerFetch());

describe("serverFetch", () => {
  test("round-trips a relative path through the installed handler", async () => {
    const seen: Request[] = [];
    installServerFetch(async (request) => {
      seen.push(request);
      return Response.json({
        ok: true,
        path: new URL(request.url).pathname,
      });
    });
    const response = await serverFetch("/users/42?expand=team");
    expect(await response.json()).toEqual({ ok: true, path: "/users/42" });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.method).toBe("GET");
    expect(new URL(seen[0]!.url).search).toBe("?expand=team");
    // A path without a leading slash is normalized too.
    await serverFetch("health");
    expect(new URL(seen[1]!.url).pathname).toBe("/health");
  });

  test("passes an existing Request through untouched", async () => {
    let captured: Request | undefined;
    installServerFetch((request) => {
      captured = request;
      return new Response("ok");
    });
    const request = new Request("http://app.test/hooks", {
      method: "POST",
      headers: { "x-signature": "abc" },
      body: "payload",
    });
    const response = await serverFetch(request);
    expect(captured).toBe(request);
    expect(await response.text()).toBe("ok");
  });

  test("applies init overrides to a Request", async () => {
    let captured: Request | undefined;
    installServerFetch(async (request) => {
      captured = request;
      return new Response(await request.text(), { status: 201 });
    });
    const response = await serverFetch(
      new Request("http://app.test/items", { method: "POST" }),
      { method: "PUT", body: "updated" }
    );
    expect(captured?.method).toBe("PUT");
    expect(response.status).toBe(201);
    expect(await response.text()).toBe("updated");
  });

  test("keeps an absolute URL and forwards init for a path", async () => {
    const seen: Request[] = [];
    installServerFetch((request) => {
      seen.push(request);
      return new Response("ok");
    });
    await serverFetch("http://elsewhere.test/a?b=1");
    expect(seen[0]?.url).toBe("http://elsewhere.test/a?b=1");
    await serverFetch("/submit", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "hello",
    });
    expect(seen[1]?.method).toBe("POST");
    expect(await seen[1]?.text()).toBe("hello");
  });

  test("a later install replaces the handler and reset removes it", async () => {
    installServerFetch(() => new Response("one"));
    expect(await (await serverFetch("/")).text()).toBe("one");
    installServerFetch(() => new Response("two"));
    expect(await (await serverFetch("/")).text()).toBe("two");
    resetServerFetch();
    expect(serverFetch("/")).rejects.toBeInstanceOf(KwivaError);
  });

  test("throws a clear KwivaError when nothing is installed", async () => {
    resetServerFetch();
    try {
      await serverFetch("/x");
      throw new Error("expected serverFetch to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(KwivaError);
      expect((error as KwivaError).code).toBe("CAPABILITY");
      expect((error as Error).message).toContain("installServerFetch");
    }
  });
});
