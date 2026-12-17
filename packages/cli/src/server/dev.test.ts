// Generated dev entry — the supervisor SIGTERMs this child on every rebuild,
// so the entry must drain through `server.close()` before exiting.

import { describe, expect, test } from "bun:test";

import { emitServeFile, devProxyFallback } from "./dev";

describe("emitServeFile", () => {
  const source = emitServeFile();

  test("is valid TypeScript", () => {
    const transpiler = new Bun.Transpiler({ loader: "ts" });
    expect(() => transpiler.transformSync(source)).not.toThrow();
  });

  test("routes both termination signals through coordinated shutdown", () => {
    expect(source).toContain('process.on("SIGINT", stop)');
    expect(source).toContain('process.on("SIGTERM", stop)');
    expect(source).toContain("server.close()");
    expect(source).not.toContain("server.stop()");
  });
});

describe("devProxyFallback", () => {
  test("is off without a target", () => {
    expect(devProxyFallback(undefined)).toBeUndefined();
  });

  test("forwards request path and query to the target origin", async () => {
    const upstream = Bun.serve({
      port: 0,
      fetch: (request) =>
        new Response(`upstream:${new URL(request.url).pathname}`),
    });
    try {
      const fallback = devProxyFallback(`http://127.0.0.1:${upstream.port}`);
      expect(fallback).toBeDefined();
      const res = await fallback?.(
        new Request("http://localhost/dev/route?x=1")
      );
      expect(await res?.text()).toBe("upstream:/dev/route");
    } finally {
      await upstream.stop(true);
    }
  });
});
