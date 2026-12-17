// Prerender: route selection, rule opt-in, --only params, file layout, skips.

import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { bunJoinPath } from "@kwivajs/core/bun-native";

import { prerenderApp, type PrerenderApp } from "./prerender";

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "kwiva-prerender-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  while (dirs.length > 0)
    rmSync(dirs.pop() as string, { recursive: true, force: true });
});

function fakeApp(overrides: Partial<PrerenderApp> = {}): PrerenderApp {
  return {
    manifest: [
      { method: "GET", fullPath: "/", routeId: "page.home" },
      { method: "GET", fullPath: "/about", routeId: "page.about" },
      { method: "GET", fullPath: "/posts/:id", routeId: "page.posts.show" },
      {
        method: "GET",
        fullPath: "/api/health",
        routeId: "HealthController.index",
      },
      {
        method: "POST",
        fullPath: "/api/health",
        routeId: "HealthController.store",
      },
    ],
    config: { routes: { "/api/health": { prerender: true } } },
    handle: async (request) => {
      const path = new URL(request.url).pathname;
      if (path === "/") return new Response("<h1>home</h1>");
      if (path === "/about") return new Response("<h1>about</h1>");
      if (path === "/api/health") return Response.json({ ok: true });
      if (path.startsWith("/posts/")) {
        return new Response(`post ${path.split("/").pop() ?? ""}`);
      }
      return new Response("missing", { status: 404 });
    },
    ...overrides,
  };
}

describe("prerenderApp", () => {
  test("renders static pages plus prerender rules and reports skips", async () => {
    const outDir = tempDir();
    let shutdowns = 0;
    const result = await prerenderApp("/app", {
      outDir,
      boot: async () =>
        fakeApp({
          shutdown: async () => {
            shutdowns += 1;
          },
        }),
    });
    expect(result.written.map((entry) => entry.path).sort()).toEqual([
      "/",
      "/about",
      "/api/health",
    ]);
    expect(shutdowns).toBe(1);
    expect(await Bun.file(bunJoinPath(outDir, "index.html")).text()).toBe(
      "<h1>home</h1>"
    );
    expect(
      await Bun.file(bunJoinPath(outDir, "about", "index.html")).text()
    ).toBe("<h1>about</h1>");
    expect(
      JSON.parse(
        await Bun.file(bunJoinPath(outDir, "api", "health.json")).text()
      )
    ).toEqual({ ok: true });
    expect(
      result.skipped.find((entry) => entry.path === "/posts/:id")?.reason
    ).toContain("parameterized");
    // Non-GET routes are out of scope, not "skipped".
    expect(
      result.skipped.some(
        (entry) => entry.method === "POST" || entry.path === "/api/health"
      )
    ).toBe(false);
  });

  test("--only fills params, restricts static pages and flags misses", async () => {
    const outDir = tempDir();
    const result = await prerenderApp("/app", {
      outDir,
      only: ["/posts/7", "/missing"],
      boot: async () => fakeApp(),
    });
    expect(result.written.map((entry) => entry.path).sort()).toEqual([
      "/api/health",
      "/posts/7",
    ]);
    expect(
      await Bun.file(bunJoinPath(outDir, "posts", "7", "index.html")).text()
    ).toBe("post 7");
    expect(result.skipped.find((entry) => entry.path === "/")?.reason).toBe(
      "not selected by --only"
    );
    expect(
      result.skipped.find((entry) => entry.path === "/missing")?.reason
    ).toBe("no matching route");
  });

  test("records non-2xx renders as skipped with the status", async () => {
    const outDir = tempDir();
    const result = await prerenderApp("/app", {
      outDir,
      only: ["/boom"],
      boot: async () =>
        fakeApp({
          manifest: [
            { method: "GET", fullPath: "/boom", routeId: "page.boom" },
          ],
          handle: async () => new Response("nope", { status: 500 }),
        }),
    });
    expect(result.written).toHaveLength(0);
    expect(result.skipped).toEqual([
      { method: "GET", path: "/boom", reason: "HTTP 500" },
    ]);
  });
});
