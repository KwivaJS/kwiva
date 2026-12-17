import { afterEach, describe, expect, test } from "bun:test";

import { http } from "./http";
import {
  createOfetchImplementation,
  getFetchImplementation,
  setFetchImplementation,
} from "./ofetch-adapter";
import { HttpError, type RecordedRequest } from "./types";

afterEach(() => {
  http.restore();
  setFetchImplementation(undefined);
});

describe("http requests", () => {
  test("parses a JSON success response", async () => {
    http.fake(() => ({ status: 200, body: { hello: "world" } }));
    const data = await http("https://api.test/hello")
      .get()
      .json<{ hello: string }>();
    expect(data).toEqual({ hello: "world" });
  });

  test("returns text bodies", async () => {
    http.fake(
      () =>
        new Response("plain body", {
          status: 200,
          headers: { "content-type": "text/plain" },
        })
    );
    expect(await http("https://api.test/plain").text()).toBe("plain body");
  });

  test("passes non-2xx responses through by default", async () => {
    http.fake(() => ({
      status: 404,
      body: { error: { code: "NOT_FOUND", message: "missing" } },
    }));
    const response = await http("https://api.test/missing").get().raw();
    expect(response.status).toBe(404);
    const data = await http("https://api.test/missing")
      .get()
      .json<{ error: { code: string } }>();
    expect(data.error.code).toBe("NOT_FOUND");
  });

  test(".throw() raises a typed error on non-2xx", async () => {
    http.fake(() => ({
      status: 422,
      body: { error: { code: "VALIDATION", message: "bad input" } },
    }));
    const pending = http("https://api.test/invalid").post({}).throw();
    await expect(pending.json()).rejects.toMatchObject({
      name: "HttpError",
      status: 422,
      message: "bad input",
    });
    await expect(
      http("https://api.test/invalid").get().throw().raw()
    ).rejects.toBeInstanceOf(HttpError);
  });

  test("retries a 500 and then succeeds", async () => {
    http.fake([{ status: 500 }, { status: 200, body: { ok: true } }]);
    const data = await http("https://api.test/flaky")
      .get()
      .retry(1, { backoffMs: 0 })
      .json<{ ok: boolean }>();
    expect(data).toEqual({ ok: true });
    http.assertSentCount(2);
  });

  test("never retries a 404 by default", async () => {
    http.fake([{ status: 404 }]);
    const response = await http("https://api.test/missing")
      .get()
      .retry(3, { backoffMs: 0 })
      .raw();
    expect(response.status).toBe(404);
    http.assertSentCount(1);
  });

  test("honours a custom retry predicate", async () => {
    http.fake([{ status: 429 }, { status: 200, body: { ok: true } }]);
    const data = await http("https://api.test/limited")
      .get()
      .retry(1, {
        backoffMs: 0,
        when: (_error, response) => response?.status === 429,
      })
      .json<{ ok: boolean }>();
    expect(data).toEqual({ ok: true });
    http.assertSentCount(2);
  });

  test("times out a slow attempt", async () => {
    http.fake(() => new Promise<Response>(() => {}));
    await expect(
      http("https://api.test/slow").get().timeout(10).raw()
    ).rejects.toThrow(/timed out/);
  });

  test("merges headers and token, and serializes object bodies", async () => {
    let captured: RecordedRequest | undefined;
    http.fake((request) => {
      captured = request;
      return { status: 200, body: { ok: true } };
    });
    await http("https://api.test/items")
      .post({ name: "kwiva" })
      .withHeaders({ "X-Custom": "yes" })
      .withToken("secret")
      .json();
    expect(captured).toMatchObject({
      method: "POST",
      url: "https://api.test/items",
      body: { name: "kwiva" },
    });
    expect(captured?.headers["x-custom"]).toBe("yes");
    expect(captured?.headers["authorization"]).toBe("Bearer secret");
    expect(captured?.headers["content-type"]).toBe("application/json");
  });
});

describe("http fakes", () => {
  test("records requests and asserts on them", async () => {
    http.fake(() => ({ status: 200 }));
    http.assertNothingSent();
    await http("https://api.test/one").get().text();
    http.assertSent((request) => request.method === "GET");
    http.assertSentCount(1);
    expect(() => http.assertNothingSent()).toThrow(/recorded 1/);
    expect(() =>
      http.assertSent((request) => request.url.endsWith("/two"))
    ).toThrow(/none matched/);
  });

  test("restore removes the fake and its records", async () => {
    http.fake(() => ({ status: 200 }));
    await http("https://api.test/one").get().text();
    setFetchImplementation(async () => new Response("adapter"));
    http.restore();
    http.assertNothingSent();
    expect(await http("https://api.test/two").text()).toBe("adapter");
  });
});

describe("ofetch seam", () => {
  test("an injected fetch implementation replaces the network", async () => {
    const calls: string[] = [];
    const fetchImpl = async (url: string | URL | Request) => {
      calls.push(String(url));
      return new Response("from-adapter", { status: 200 });
    };
    setFetchImplementation(fetchImpl);
    expect(getFetchImplementation().fetch).toBe(fetchImpl);
    expect(await http("https://api.test/injected").text()).toBe("from-adapter");
    expect(calls).toEqual(["https://api.test/injected"]);
  });

  test("createOfetchImplementation wraps a fetch function", () => {
    const fetchImpl = async () => new Response("x");
    expect(createOfetchImplementation(fetchImpl).fetch).toBe(fetchImpl);
  });
});
