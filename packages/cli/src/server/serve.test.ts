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

const FIXTURE = join(import.meta.dir, "..", "..", "test-fixtures", "demo-app");

describe("startApp", () => {
  test("boots an app root, listens, and drains on close", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-serve-"));
    try {
      // The fixture imports `@kwivajs/http`; resolve it from the CLI workspace.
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
          'import { defineController } from "@kwivajs/http";',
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

  test("serves the built client bundle and forwards its manifest", async () => {
    const clientDir = mkdtempSync(join(tmpdir(), "kwiva-built-"));
    try {
      mkdirSync(join(clientDir, "chunks"), { recursive: true });
      writeFileSync(
        join(clientDir, "asset-manifest.gen.json"),
        JSON.stringify({
          entry: "client",
          files: {
            client: "client.js",
            "client.js": "client.js",
            "chunk:index": "chunks/index-a1b2c3.js",
          },
          css: ["client.css"],
        })
      );
      writeFileSync(join(clientDir, "client.js"), 'console.log("client");\n');
      writeFileSync(
        join(clientDir, "client.css"),
        ":root{color-scheme:dark}\n"
      );
      writeFileSync(
        join(clientDir, "chunks", "index-a1b2c3.js"),
        "export const index = 1;\n"
      );

      const app = await startApp({
        root: FIXTURE,
        port: 0,
        name: "probe",
        clientDir,
      });
      try {
        const page = await fetch(`${app.url}/posts`);
        expect(page.status).toBe(200);
        const html = await page.text();
        expect(html).toContain('src="/__kwiva/assets/client.js"');
        expect(html).toContain(
          '<link rel="stylesheet" href="/__kwiva/assets/client.css">'
        );

        const chunk = await fetch(
          `${app.url}/__kwiva/assets/chunks/index-a1b2c3.js`
        );
        expect(chunk.status).toBe(200);
        expect(chunk.headers.get("content-type")).toContain("javascript");
        expect(chunk.headers.get("cache-control")).toContain("immutable");

        const traversal = await fetch(
          `${app.url}/__kwiva/assets/%2e%2e%2f%2e%2e%2fpackage.json`
        );
        expect(traversal.status).toBe(404);
      } finally {
        await app.close();
      }
    } finally {
      rmSync(clientDir, { recursive: true, force: true });
    }
  });
});
