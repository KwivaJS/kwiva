// API versioning: each strategy, precedence, unknown versions, default and
// deprecation headers (W4-07, ADR-0145).

import { describe, expect, test } from "bun:test";
import { createAppContext, createLogger } from "@kwivajs/core";

import { defineController } from "../controller/define-controller";
import type { Middleware } from "./define-middleware";
import { apiVersion, apiVersioning, versionedGroup } from "./api-version";
import { bootApp } from "../server/boot";
import { createServer } from "../server/server";
import type { ControllerBuilder } from "../controller/define-controller";

function appContext() {
  return createAppContext(
    {} as never,
    {},
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

function serve(
  middleware: Middleware[],
  routes?: (api: ControllerBuilder) => void,
  prefix = ""
) {
  const controller = defineController({
    prefix,
    middleware,
    routes: (api) => {
      api.get("/*", (ctx) => ({ version: apiVersion(ctx) ?? null }));
      routes?.(api);
    },
  });
  const server = createServer({ port: 0 });
  const manifest = bootApp(server, {
    appCtx: appContext(),
    controllers: [{ name: "VersionController", controller }],
  });
  return { server, manifest };
}

const get = (path: string, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${path}`, { headers });

describe("apiVersioning strategies", () => {
  const options = {
    versions: ["1", "2", "3"] as string[],
    defaultVersion: "1",
  };

  test("URL path prefix wins and resolves the version", async () => {
    const { server } = serve([apiVersioning(options)]);
    const res = await server.handle(get("/api/v2/echo"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ version: "2" });
  });

  test("Accept media type resolves a version", async () => {
    const { server } = serve([apiVersioning(options)]);
    const res = await server.handle(
      get("/echo", { accept: "application/vnd.kwiva.v2+json" })
    );
    expect(await res.json()).toEqual({ version: "2" });
  });

  test("X-API-Version header resolves a version (v prefix normalized)", async () => {
    const { server } = serve([apiVersioning(options)]);
    const res = await server.handle(get("/echo", { "x-api-version": "v2" }));
    expect(await res.json()).toEqual({ version: "2" });
  });

  test("precedence is path > Accept > header > default", async () => {
    const { server } = serve([apiVersioning(options)]);
    const res = await server.handle(
      get("/api/v1/echo", {
        accept: "application/vnd.kwiva.v2+json",
        "x-api-version": "3",
      })
    );
    expect(await res.json()).toEqual({ version: "1" });
  });

  test("an unversioned request falls back to the app default", async () => {
    const { server } = serve([apiVersioning(options)]);
    const res = await server.handle(get("/echo"));
    expect(await res.json()).toEqual({ version: "1" });
  });

  test("no default leaves the request unversioned", async () => {
    const { server } = serve([apiVersioning({ versions: ["1", "2"] })]);
    const res = await server.handle(get("/echo"));
    expect(await res.json()).toEqual({ version: null });
  });

  test("a non-version path segment does not count as a version", async () => {
    const { server } = serve([apiVersioning(options)]);
    const res = await server.handle(get("/api/users"));
    expect(await res.json()).toEqual({ version: "1" });
  });
});

describe("apiVersioning unknown versions", () => {
  const options = { versions: ["1", "2"], defaultVersion: "1" };

  test.each([
    ["path", "/api/v9/echo", {}],
    ["Accept", "/echo", { accept: "application/vnd.kwiva.v9+json" }],
    ["header", "/echo", { "x-api-version": "9" }],
  ])(
    "unknown %s version is a 400, never a fallback",
    async (_name, path, headers) => {
      const { server } = serve([apiVersioning(options)]);
      const res = await server.handle(
        get(path as string, headers as Record<string, string>)
      );
      expect(res.status).toBe(400);
      const body = (await res.json()) as {
        error: { code: string; fields: unknown };
      };
      expect(body.error.code).toBe("BAD_REQUEST");
      expect(body.error.fields).toEqual({
        version: "9",
        available: ["1", "2"],
      });
    }
  );
});

describe("apiVersioning deprecation registry", () => {
  test("deprecated versions stage Deprecation, Sunset and Warning headers", async () => {
    const { server } = serve([
      apiVersioning({
        versions: {
          "1": {
            deprecated: true,
            sunset: "2027-01-01T00:00:00Z",
            message: "Move to v2",
          },
          "2": {},
        },
        defaultVersion: "1",
      }),
    ]);
    const deprecated = await server.handle(get("/echo"));
    expect(deprecated.headers.get("deprecation")).toBe("true");
    expect(deprecated.headers.get("sunset")).toBe(
      "Fri, 01 Jan 2027 00:00:00 GMT"
    );
    expect(deprecated.headers.get("warning")).toBe('299 - "Move to v2"');
    expect(deprecated.headers.get("x-api-version")).toBe("1");

    const current = await server.handle(get("/api/v2/echo"));
    expect(current.headers.get("deprecation")).toBeNull();
    expect(current.headers.get("sunset")).toBeNull();
  });
});

describe("versionedGroup", () => {
  test("composes with the controller prefix and the path strategy", async () => {
    const { server, manifest } = serve(
      [apiVersioning({ versions: ["1", "2"], defaultVersion: "1" })],
      (api) => {
        versionedGroup(
          api,
          "2",
          (group) => {
            group.get("/things", (ctx) => ({ version: apiVersion(ctx) }));
          },
          { prefix: "" }
        );
      },
      "/api"
    );
    const mounted = manifest.find(
      (entry) => entry.fullPath === "/api/v2/things"
    );
    expect(mounted).toBeDefined();
    expect(mounted?.namePrefix).toBe("v2");
    const res = await server.handle(get("/api/v2/things"));
    expect(await res.json()).toEqual({ version: "2" });
  });
});
