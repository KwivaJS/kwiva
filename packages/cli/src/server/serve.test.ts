// `startApp` — the app-owned listen seam used by a generated server entry.

import { describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { startApp } from "./serve";

describe("startApp", () => {
  test("boots an app root, listens, and drains on close", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-serve-"));
    try {
      // The fixture imports `@kwiva/http`; resolve it from the CLI workspace.
      symlinkSync(
        join(import.meta.dir, "../../node_modules"),
        join(root, "node_modules"),
        "dir"
      );
      const controller = join(root, "src/app/http/controllers");
      mkdirSync(controller, { recursive: true });
      writeFileSync(
        join(controller, "welcome.ts"),
        [
          'import { defineController } from "@kwiva/http";',
          "export const WelcomeController = defineController({",
          '  routes: (api) => { api.get("/", (ctx) => ctx.html("<h1>ok</h1>")); },',
          "});",
          "",
        ].join("\n")
      );
      const app = await startApp({ root, port: 0, name: "probe" });
      try {
        const res = await fetch(`${app.url}/`);
        expect(res.status).toBe(200);
        expect(await res.text()).toContain("ok");
      } finally {
        await app.close();
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
