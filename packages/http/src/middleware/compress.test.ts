import { describe, expect, test } from "bun:test";

import { compress, type CompressOptions } from "./compress";
import type { HttpContext } from "../pipeline/context";

function fakeCtx(requestHeaders: Record<string, string> = {}): {
  ctx: HttpContext;
  staged: Record<string, string>;
} {
  const staged: Record<string, string> = {};
  const ctx = {
    request: new Request("http://localhost/"),
    headers: requestHeaders,
    header(name: string, value: string) {
      staged[name] = value;
    },
    json: (data: unknown, init?: ResponseInit) => Response.json(data, init),
    text: (body: string, init?: ResponseInit) =>
      new Response(body, {
        status: 200,
        ...init,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          ...init?.headers,
        },
      }),
    html: (body: string, init?: ResponseInit) =>
      new Response(body, {
        status: 200,
        ...init,
        headers: {
          "content-type": "text/html; charset=utf-8",
          ...init?.headers,
        },
      }),
  } as unknown as HttpContext;
  return { ctx, staged };
}

async function run(
  options: CompressOptions,
  requestHeaders: Record<string, string> = {}
): Promise<{
  ctx: HttpContext;
  staged: Record<string, string>;
  extended: Partial<HttpContext> | undefined;
}> {
  const { ctx, staged } = fakeCtx(requestHeaders);
  let extended: Partial<HttpContext> | undefined;
  await compress(options).step(ctx, (extension) => {
    extended = extension;
    if (extension !== undefined) Object.assign(ctx, extension);
  });
  return { ctx, staged, extended };
}

const LONG = "kwiva compressible body ".repeat(100);

describe("compress", () => {
  test("gzips a long text body when the client accepts gzip", async () => {
    const { ctx, staged } = await run({}, { "accept-encoding": "gzip" });
    const response = ctx.text(LONG);
    expect(response.headers.get("content-encoding")).toBe("gzip");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(new TextDecoder().decode(Bun.gunzipSync(bytes))).toBe(LONG);
    expect(staged["Vary"]).toBe("Accept-Encoding");
  });

  test("falls back to identity when no encoding is accepted", async () => {
    const { ctx, extended } = await run({}, { "accept-encoding": "identity" });
    expect(extended).toBeUndefined();
    const response = ctx.text(LONG);
    expect(response.headers.get("content-encoding")).toBeNull();
    expect(await response.text()).toBe(LONG);
  });

  test("skips bodies below the threshold", async () => {
    const { ctx } = await run(
      { threshold: 1024 },
      { "accept-encoding": "gzip" }
    );
    const response = ctx.text("short");
    expect(response.headers.get("content-encoding")).toBeNull();
    expect(await response.text()).toBe("short");
  });

  test("compresses json and honours the type allow-list", async () => {
    const { ctx } = await run(
      { types: ["application/json"] },
      { "accept-encoding": "gzip" }
    );
    const json = ctx.json({ payload: LONG });
    expect(json.headers.get("content-encoding")).toBe("gzip");
    const text = ctx.text(LONG);
    expect(text.headers.get("content-encoding")).toBeNull();
  });

  test("supports deflate", async () => {
    const { ctx } = await run({}, { "accept-encoding": "deflate" });
    const response = ctx.text(LONG);
    expect(response.headers.get("content-encoding")).toBe("deflate");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(new TextDecoder().decode(Bun.inflateSync(bytes))).toBe(LONG);
  });

  test("never compresses event streams", async () => {
    const { ctx } = await run({}, { "accept-encoding": "gzip" });
    const response = ctx.text(LONG, {
      headers: { "content-type": "text/event-stream" },
    });
    expect(response.headers.get("content-encoding")).toBeNull();
  });
});
