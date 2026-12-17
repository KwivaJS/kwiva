import { describe, expect, test } from "bun:test";

import { requestId, type RequestIdOptions } from "./request-id";
import type { HttpContext } from "../pipeline/context";

function fakeCtx(
  url = "http://localhost/",
  headers: Record<string, string> = {}
): { ctx: HttpContext; staged: Record<string, string> } {
  const staged: Record<string, string> = {};
  const request = new Request(url, { headers });
  const ctx = {
    request,
    headers: Object.fromEntries(request.headers.entries()),
    header(name: string, value: string) {
      staged[name] = value;
    },
  } as unknown as HttpContext;
  return { ctx, staged };
}

async function run(
  options: RequestIdOptions = {},
  headers: Record<string, string> = {}
): Promise<{
  extended: Partial<HttpContext> | undefined;
  staged: Record<string, string>;
}> {
  const { ctx, staged } = fakeCtx("http://localhost/", headers);
  let extended: Partial<HttpContext> | undefined;
  await requestId(options).step(ctx, (extension) => {
    extended = extension;
    return "continued";
  });
  return { extended, staged };
}

describe("requestId", () => {
  test("reuses the incoming header and echoes it", async () => {
    const { extended, staged } = await run({}, { "x-request-id": "req-123" });
    expect(extended?.requestId).toBe("req-123");
    expect(staged["x-request-id"]).toBe("req-123");
  });

  test("generates an id when the request carries none", async () => {
    const { extended, staged } = await run({ generate: () => "generated" });
    expect(extended?.requestId).toBe("generated");
    expect(staged["x-request-id"]).toBe("generated");
  });

  test("defaults to a random uuid", async () => {
    const { extended, staged } = await run();
    expect(extended?.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(staged["x-request-id"]).toBe(extended?.requestId ?? "");
  });

  test("honours a custom header name", async () => {
    const { extended, staged } = await run(
      { header: "x-trace-id" },
      { "x-trace-id": "trace-1" }
    );
    expect(extended?.requestId).toBe("trace-1");
    expect(staged["x-trace-id"]).toBe("trace-1");
    expect(staged["x-request-id"]).toBeUndefined();
  });

  test("treats an empty incoming header as absent", async () => {
    const { extended } = await run(
      { generate: () => "fresh" },
      { "x-request-id": "" }
    );
    expect(extended?.requestId).toBe("fresh");
  });
});
