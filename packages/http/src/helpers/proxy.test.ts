import { describe, expect, test } from "bun:test";
import { KwivaError } from "@kwivajs/core";

import type { HttpContext } from "../pipeline/context";
import { getProxyRequestHeaders, proxy, proxyRequest } from "./proxy";

interface Capture {
  fetch: (request: Request) => Promise<Response>;
  requests: Request[];
}

/** Fake fetch that records every outgoing Request. */
function capture(status = 201): Capture {
  const requests: Request[] = [];
  return {
    requests,
    fetch: async (request) => {
      requests.push(request);
      return new Response("upstream", {
        status,
        headers: { "x-upstream": "yes", connection: "close" },
      });
    },
  };
}

function ctxOf(request: Request, body: unknown): HttpContext {
  return { request, body } as HttpContext;
}

describe("getProxyRequestHeaders", () => {
  const headers = new Headers({
    connection: "keep-alive",
    "keep-alive": "timeout=5",
    "transfer-encoding": "chunked",
    upgrade: "websocket",
    te: "trailers",
    trailer: "x-checksum",
    "proxy-authorization": "Basic abc",
    "proxy-authenticate": "Basic",
    host: "localhost:3000",
    cookie: "session=1",
    authorization: "Bearer token",
    "content-type": "application/json",
    "x-request-id": "r1",
  });

  test("drops hop-by-hop, host, cookie and authorization by default", () => {
    const out = getProxyRequestHeaders(headers);
    for (const name of [
      "connection",
      "keep-alive",
      "transfer-encoding",
      "upgrade",
      "te",
      "trailer",
      "proxy-authorization",
      "proxy-authenticate",
      "host",
      "cookie",
      "authorization",
    ]) {
      expect(out.get(name)).toBeNull();
    }
    expect(out.get("content-type")).toBe("application/json");
    expect(out.get("x-request-id")).toBe("r1");
  });

  test("forward keeps named headers (case-insensitive), hop-by-hop still goes", () => {
    const out = getProxyRequestHeaders(headers, {
      forward: ["Authorization", "COOKIE", "Connection"],
    });
    expect(out.get("authorization")).toBe("Bearer token");
    expect(out.get("cookie")).toBe("session=1");
    expect(out.get("host")).toBeNull();
    expect(out.get("connection")).toBeNull();
  });
});

describe("proxy", () => {
  test("joins target + pathname + search without doubled slashes", async () => {
    const { fetch, requests } = capture();
    const request = new Request("http://localhost:3000/users/42?page=2");
    await proxy(request, "https://api.example.com/", { fetch });
    expect(requests[0]?.url).toBe("https://api.example.com/users/42?page=2");
  });

  test("keeps a base path and merges a target query", async () => {
    const { fetch, requests } = capture();
    const request = new Request("http://localhost/users?page=2");
    await proxy(request, "https://api.example.com/api?key=1", { fetch });
    expect(requests[0]?.url).toBe(
      "https://api.example.com/api/users?key=1&page=2"
    );
  });

  test("forwards method, streamed body and filtered headers", async () => {
    const { fetch, requests } = capture();
    const request = new Request("http://localhost:3000/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "session=secret",
        authorization: "Bearer secret",
        host: "localhost:3000",
        "x-trace": "abc",
      },
      body: JSON.stringify({ item: "book" }),
    });
    await proxy(request, "https://api.example.com", { fetch });
    const outgoing = requests[0];
    expect(outgoing?.method).toBe("POST");
    expect(outgoing?.headers.get("x-trace")).toBe("abc");
    expect(outgoing?.headers.get("content-type")).toBe("application/json");
    expect(outgoing?.headers.get("cookie")).toBeNull();
    expect(outgoing?.headers.get("authorization")).toBeNull();
    expect(outgoing?.headers.get("host")).toBeNull();
    expect(await outgoing?.text()).toBe('{"item":"book"}');
  });

  test("forwardHeaders and options.headers re-add what was dropped", async () => {
    const { fetch, requests } = capture();
    const request = new Request("http://localhost/me", {
      headers: { authorization: "Bearer token", cookie: "session=1" },
    });
    await proxy(request, "https://api.example.com", {
      fetch,
      forwardHeaders: ["authorization"],
      headers: { "x-extra": "1", authorization: "Bearer override" },
    });
    const outgoing = requests[0];
    expect(outgoing?.headers.get("authorization")).toBe("Bearer override");
    expect(outgoing?.headers.get("cookie")).toBeNull();
    expect(outgoing?.headers.get("x-extra")).toBe("1");
  });

  test("relays status, filtered headers and body", async () => {
    const fetch = async () =>
      new Response("pong", {
        status: 202,
        headers: {
          "x-upstream": "yes",
          connection: "close",
          "proxy-authenticate": "Basic",
        },
      });
    const response = await proxy(
      new Request("http://localhost/ping"),
      "https://api.example.com",
      { fetch }
    );
    expect(response.status).toBe(202);
    expect(response.headers.get("x-upstream")).toBe("yes");
    expect(response.headers.get("connection")).toBeNull();
    expect(response.headers.get("proxy-authenticate")).toBeNull();
    expect(await response.text()).toBe("pong");
  });

  test("relays a null-body status", async () => {
    const fetch = async () => new Response(null, { status: 204 });
    const response = await proxy(
      new Request("http://localhost/ping"),
      "https://api.example.com",
      { fetch }
    );
    expect(response.status).toBe(204);
    expect(response.body).toBeNull();
  });

  test("an internal target dispatches through options.fetch", async () => {
    const { fetch, requests } = capture();
    const request = new Request("http://localhost:3000/api/users?limit=5");
    await proxy(request, "/internal", { fetch });
    expect(requests[0]?.url).toBe(
      "http://localhost:3000/internal/api/users?limit=5"
    );
  });

  test("an internal target without fetch throws a clear error", async () => {
    const request = new Request("http://localhost/x");
    await expect(proxy(request, "/internal")).rejects.toThrow(KwivaError);
    await expect(proxy(request, "/internal")).rejects.toThrow(/options\.fetch/);
  });
});

describe("proxyRequest", () => {
  test("forwards ctx method, parsed body and filtered headers", async () => {
    const { fetch, requests } = capture();
    const request = new Request("http://localhost:3000/orders", {
      method: "PUT",
      headers: {
        "content-type": "application/json",
        cookie: "session=1",
        "x-trace": "t1",
      },
    });
    await proxyRequest(
      ctxOf(request, { item: "pen" }),
      "https://api.example.com/",
      {
        fetch,
      }
    );
    const outgoing = requests[0];
    expect(outgoing?.method).toBe("PUT");
    expect(outgoing?.url).toBe("https://api.example.com/orders");
    expect(outgoing?.headers.get("x-trace")).toBe("t1");
    expect(outgoing?.headers.get("cookie")).toBeNull();
    expect(await outgoing?.text()).toBe('{"item":"pen"}');
  });

  test("prefers a non-stream ctx.request.body, else the parsed ctx.body", async () => {
    const { fetch, requests } = capture();
    const request = {
      url: "http://localhost/direct",
      method: "POST",
      headers: new Headers({ "x-a": "1" }),
      body: { direct: true },
    } as unknown as Request;
    await proxyRequest(
      ctxOf(request, { parsed: true }),
      "https://api.example.com",
      {
        fetch,
      }
    );
    expect(await requests[0]?.text()).toBe('{"direct":true}');

    const raw = new Request("http://localhost/parsed", { method: "POST" });
    await proxyRequest(
      ctxOf(raw, { parsed: true }),
      "https://api.example.com",
      {
        fetch,
      }
    );
    expect(await requests[1]?.text()).toBe('{"parsed":true}');
  });

  test("serializes a string body and adds a JSON content type when absent", async () => {
    const { fetch, requests } = capture();
    const request = new Request("http://localhost/text", { method: "POST" });
    await proxyRequest(ctxOf(request, { a: 1 }), "https://api.example.com", {
      fetch,
    });
    const outgoing = requests[0];
    expect(outgoing?.headers.get("content-type")).toBe("application/json");
    expect(await outgoing?.text()).toBe('{"a":1}');
  });

  test("an internal target resolves against the request origin", async () => {
    const { fetch, requests } = capture();
    const request = new Request("http://localhost:3000/orders?page=1");
    await proxyRequest(ctxOf(request, undefined), "/in-process?from=proxy", {
      fetch,
    });
    expect(requests[0]?.url).toBe(
      "http://localhost:3000/in-process/orders?from=proxy&page=1"
    );
  });
});
