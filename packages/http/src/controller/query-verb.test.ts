// QUERY verb (PAR-058): builder registration, kernel dispatch with a parsed
// body, 405 Allow listing, and unchanged HEAD fallback.

import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger } from "@kwivajs/core";

import { defineController } from "./define-controller";
import { createKernel } from "../engine/server";

const app = createAppContext(
  {} as never,
  {},
  {},
  {},
  {},
  createLogger({ level: "error" })
);

function kernelWith(setup: Parameters<typeof defineController>[0]["routes"]) {
  const kernel = createKernel();
  kernel.addRoutes(defineController({ routes: setup }).routes, app);
  return kernel;
}

describe("QUERY verb", () => {
  test("api.query registers a QUERY route", () => {
    const controller = defineController({
      prefix: "/search",
      routes: (api) => {
        api.query("/", () => "ok");
      },
    });
    expect(controller.routes[0]?.method).toBe("QUERY");
    expect(controller.routes[0]?.fullPath).toBe("/search");
  });

  test("api.query accepts route options like the other verbs", () => {
    const controller = defineController({
      routes: (api) => {
        api.query("/search", {
          summary: "Search",
          handler: () => "ok",
        });
      },
    });
    expect(controller.routes[0]?.method).toBe("QUERY");
    expect(controller.routes[0]?.summary).toBe("Search");
  });

  test("the kernel dispatches QUERY and parses the body via readBody", async () => {
    const kernel = kernelWith((api) =>
      api.query("/search", (ctx) =>
        Response.json({ body: ctx.body, limit: ctx.query.limit })
      )
    );
    const res = await kernel.handle(
      new Request("http://localhost/search?limit=5", {
        method: "QUERY",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "kwiva" }),
      })
    );
    expect(res?.status).toBe(200);
    expect(await res?.json()).toEqual({
      body: { name: "kwiva" },
      limit: "5",
    });
  });

  test("405 Allow lists QUERY alongside the other verbs", async () => {
    const kernel = kernelWith((api) => {
      api.get("/items", () => "list");
      api.query("/items", () => "search");
    });
    const res = await kernel.handle(
      new Request("http://localhost/items", { method: "DELETE" })
    );
    expect(res?.status).toBe(405);
    expect(res?.headers.get("allow")).toBe("GET, HEAD, QUERY");
  });

  test("HEAD falls back to GET, not QUERY", async () => {
    const kernel = kernelWith((api) => {
      api.get(
        "/head-check",
        () => new Response("get", { headers: { "x-route": "get" } })
      );
      api.query(
        "/head-check",
        () => new Response("query", { headers: { "x-route": "query" } })
      );
    });
    const res = await kernel.handle(
      new Request("http://localhost/head-check", { method: "HEAD" })
    );
    expect(res?.status).toBe(200);
    expect(res?.headers.get("x-route")).toBe("get");
    expect(await res?.text()).toBe("");
  });

  test("HEAD on a QUERY-only path is a 405", async () => {
    const kernel = kernelWith((api) => api.query("/only-query", () => "ok"));
    const res = await kernel.handle(
      new Request("http://localhost/only-query", { method: "HEAD" })
    );
    expect(res?.status).toBe(405);
    expect(res?.headers.get("allow")).toBe("QUERY");
  });
});
