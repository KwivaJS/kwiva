import { describe, expect, test } from "bun:test";

import { ValidationError } from "@kwivajs/core";

import {
  JSON_RPC_ERROR_CODES,
  jsonRpc,
  type JsonRpcOptions,
  type JsonRpcResponse,
} from "./json-rpc";
import type { HttpContext } from "../pipeline/context";

interface FakeInit {
  method?: string;
  /** Parsed body handed to the ctx (mirrors a body parser). */
  body?: unknown;
  /** Leave `ctx.body` undefined so the middleware reads the request. */
  omitCtxBody?: boolean;
  headers?: Record<string, string>;
}

interface RunResult {
  response: Response;
  ctx: HttpContext;
  staged: Record<string, string>;
}

function fakeCtx(init: FakeInit = {}): {
  ctx: HttpContext;
  staged: Record<string, string>;
} {
  const method = init.method ?? "POST";
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...init.headers,
  };
  const staged: Record<string, string> = {};
  const noBody = method === "GET" || method === "HEAD";
  const request = new Request("http://localhost/rpc", {
    method,
    headers,
    body:
      noBody || init.body === undefined
        ? undefined
        : typeof init.body === "string"
          ? init.body
          : JSON.stringify(init.body),
  });
  const ctx = {
    request,
    headers,
    body: init.omitCtxBody === true ? undefined : init.body,
    ip: "127.0.0.1",
    header(name: string, value: string) {
      staged[name] = value;
    },
    json: (data: unknown, responseInit?: ResponseInit) =>
      Response.json(data, responseInit),
    noContent: () => new Response(null, { status: 204 }),
  } as unknown as HttpContext;
  return { ctx, staged };
}

async function run(
  options: JsonRpcOptions,
  init: FakeInit = {}
): Promise<RunResult> {
  const { ctx, staged } = fakeCtx(init);
  const response = (await jsonRpc(options).step(
    ctx,
    () => undefined
  )) as Response;
  return { response, ctx, staged };
}

function add(params: unknown): number {
  return (params as number[]).reduce((sum, value) => sum + value, 0);
}

describe("jsonRpc", () => {
  test("answers a single request with a result envelope", async () => {
    const { response } = await run(
      { methods: { add } },
      { body: { jsonrpc: "2.0", method: "add", params: [1, 2, 3], id: 1 } }
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: 6,
    });
  });

  test("awaits async handlers and passes the ctx", async () => {
    let seenIp = "";
    const { response } = await run(
      {
        methods: {
          who: async (_params, ctx) => {
            await Promise.resolve();
            seenIp = ctx.ip;
            return "ok";
          },
        },
      },
      { body: { jsonrpc: "2.0", method: "who", id: "a" } }
    );
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: "a",
      result: "ok",
    });
    expect(seenIp).toBe("127.0.0.1");
  });

  test("normalizes an undefined result to null", async () => {
    const { response } = await run(
      { methods: { ping: () => undefined } },
      { body: { jsonrpc: "2.0", method: "ping", id: 7 } }
    );
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: 7,
      result: null,
    });
  });

  test("keeps a null id as a request id", async () => {
    const { response } = await run(
      { methods: { ping: () => "pong" } },
      { body: { jsonrpc: "2.0", method: "ping", id: null } }
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: null,
      result: "pong",
    });
  });

  test("answers notifications with 204 and runs the handler", async () => {
    let called = false;
    const { response } = await run(
      {
        methods: {
          ping: () => {
            called = true;
          },
        },
      },
      { body: { jsonrpc: "2.0", method: "ping" } }
    );
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(called).toBe(true);
  });

  test("does not answer an unknown method notification", async () => {
    const { response } = await run(
      { methods: {} },
      { body: { jsonrpc: "2.0", method: "nope" } }
    );
    expect(response.status).toBe(204);
  });

  test("answers a batch and drops notifications from it", async () => {
    const { response } = await run(
      {
        methods: {
          add,
          note: () => "ignored",
        },
      },
      {
        body: [
          { jsonrpc: "2.0", method: "add", params: [2, 2], id: 1 },
          { jsonrpc: "2.0", method: "note" },
          { jsonrpc: "2.0", method: "missing", id: "x" },
        ],
      }
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as JsonRpcResponse[];
    expect(body).toHaveLength(2);
    expect(body[0]).toEqual({ jsonrpc: "2.0", id: 1, result: 4 });
    expect(body[1]).toEqual({
      jsonrpc: "2.0",
      id: "x",
      error: {
        code: JSON_RPC_ERROR_CODES.methodNotFound,
        message: "Method not found: missing",
      },
    });
  });

  test("answers a batch of only notifications with 204", async () => {
    const { response } = await run(
      { methods: { note: () => 1 } },
      { body: [{ jsonrpc: "2.0", method: "note" }] }
    );
    expect(response.status).toBe(204);
  });

  test("reports invalid batch entries individually", async () => {
    const { response } = await run(
      { methods: { ok: () => true } },
      {
        body: [
          1,
          { jsonrpc: "2.0", method: "ok", id: 2 },
          { jsonrpc: "1.0", method: "ok", id: 3 },
        ],
      }
    );
    const body = (await response.json()) as JsonRpcResponse[];
    expect(body).toHaveLength(3);
    expect(body[0]).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: {
        code: JSON_RPC_ERROR_CODES.invalidRequest,
        message: "Invalid Request",
      },
    });
    expect(body[1]).toEqual({ jsonrpc: "2.0", id: 2, result: true });
    expect(body[2]).toMatchObject({ id: 3, error: { code: -32600 } });
  });

  test("rejects an empty batch with one error object", async () => {
    const { response } = await run({ methods: {} }, { body: [] });
    const body = await response.json();
    expect(Array.isArray(body)).toBe(false);
    expect(body).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: {
        code: JSON_RPC_ERROR_CODES.invalidRequest,
        message: "Invalid Request",
      },
    });
  });

  test("returns -32700 for malformed JSON", async () => {
    const { response } = await run({ methods: {} }, { body: "{not json" });
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: { code: JSON_RPC_ERROR_CODES.parse, message: "Parse error" },
    });
  });

  test("reads and parses the request when no body parser ran", async () => {
    const { response } = await run(
      { methods: { add } },
      {
        omitCtxBody: true,
        body: { jsonrpc: "2.0", method: "add", params: [4, 5], id: 9 },
      }
    );
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: 9,
      result: 9,
    });
  });

  test("returns -32600 for a structurally invalid request", async () => {
    const { response } = await run(
      { methods: {} },
      { body: { jsonrpc: "2.0", method: 42, id: 1 } }
    );
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: 1,
      error: {
        code: JSON_RPC_ERROR_CODES.invalidRequest,
        message: "Invalid Request",
      },
    });
  });

  test("rejects non-object/array params", async () => {
    const { response } = await run(
      { methods: {} },
      { body: { jsonrpc: "2.0", method: "x", params: "nope", id: 1 } }
    );
    expect(await response.json()).toMatchObject({
      error: { code: JSON_RPC_ERROR_CODES.invalidRequest },
    });
  });

  test("returns -32601 for an unknown method", async () => {
    const { response } = await run(
      { methods: {} },
      { body: { jsonrpc: "2.0", method: "ghost", id: 3 } }
    );
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: 3,
      error: {
        code: JSON_RPC_ERROR_CODES.methodNotFound,
        message: "Method not found: ghost",
      },
    });
  });

  test("maps ValidationError to -32602 with its fields", async () => {
    const { response } = await run(
      {
        methods: {
          strict: () => {
            throw new ValidationError("bad params", {
              fields: { name: "required" },
            });
          },
        },
      },
      { body: { jsonrpc: "2.0", method: "strict", id: 4 } }
    );
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: 4,
      error: {
        code: JSON_RPC_ERROR_CODES.invalidParams,
        message: "bad params",
        data: { name: "required" },
      },
    });
  });

  test("maps unexpected errors to -32603 without leaking the message", async () => {
    const { response } = await run(
      {
        methods: {
          boom: () => {
            throw new Error("secret detail");
          },
        },
      },
      { body: { jsonrpc: "2.0", method: "boom", id: 5 } }
    );
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: 5,
      error: { code: JSON_RPC_ERROR_CODES.internal, message: "Internal error" },
    });
  });

  test("lets onError customize the internal error body", async () => {
    let seen: unknown;
    const { response } = await run(
      {
        methods: {
          boom: () => {
            throw new Error("secret detail");
          },
        },
        onError: (error) => {
          seen = error;
          return { code: -32000, message: "Try later", data: { retry: true } };
        },
      },
      { body: { jsonrpc: "2.0", method: "boom", id: 6 } }
    );
    expect((seen as Error).message).toBe("secret detail");
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: 6,
      error: { code: -32000, message: "Try later", data: { retry: true } },
    });
  });

  test("requires POST", async () => {
    const { response, staged } = await run({ methods: {} }, { method: "GET" });
    expect(response.status).toBe(405);
    expect(staged["Allow"]).toBe("POST");
  });

  test("requires a JSON content type", async () => {
    const { response } = await run(
      { methods: {} },
      {
        headers: { "content-type": "text/plain" },
        body: { jsonrpc: "2.0", method: "x", id: 1 },
      }
    );
    expect(response.status).toBe(415);
    expect(await response.json()).toMatchObject({
      error: { code: JSON_RPC_ERROR_CODES.invalidRequest },
    });
  });

  test("accepts a +json content type", async () => {
    const { response } = await run(
      { methods: { ping: () => "pong" } },
      {
        headers: { "content-type": "application/json-rpc+json; charset=utf-8" },
        body: { jsonrpc: "2.0", method: "ping", id: 1 },
      }
    );
    expect(response.status).toBe(200);
  });
});
