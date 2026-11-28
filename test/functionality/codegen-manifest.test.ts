// Codegen/runtime parity: every route id emitted by `kwiva dev` codegen must
// exist in the manifest produced by the real boot seam. Drift here makes the
// generated typed client lie about the running app.

import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { collectRoutes } from "../../packages/cli/src/codegen/route-tree";
import { bootAppFromRoot } from "../../packages/testing/src/boot/boot-app-root";

const ROOT = join(
  import.meta.dir,
  "../../packages/testing/src/tests/fixtures/app"
);

describe("codegen/manifest parity", () => {
  test("generated route ids are a subset of the boot manifest", async () => {
    const collected = await collectRoutes(ROOT);
    const generated = collected.map((route) => route.id).sort();
    expect(generated.length).toBeGreaterThan(0);

    const booted = await bootAppFromRoot({
      root: ROOT,
      configureDb: false,
      mountModelRoutes: false,
    });
    const manifestIds = new Set(booted.manifest.map((route) => route.routeId));
    const missing = generated.filter((id) => !manifestIds.has(id));
    expect(missing).toEqual([]);
  }, 30_000);
});
