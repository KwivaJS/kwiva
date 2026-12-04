// Generated dev entry — the supervisor SIGTERMs this child on every rebuild,
// so the entry must drain through `server.close()` before exiting.

import { describe, expect, test } from "bun:test";

import { emitServeFile } from "./dev";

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
