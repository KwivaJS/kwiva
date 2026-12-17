// Maintenance mode: on/off, bypass matrix, content negotiation and the store
// round-trip (W4-06, ADR-0145).

import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAppContext, createLogger } from "@kwivajs/core";

import { defineController } from "../controller/define-controller";
import {
  fileMaintenanceStore,
  maintenance,
  type MaintenanceState,
  type MaintenanceStore,
} from "./maintenance";
import { signedUrl } from "./signed";
import { bootApp } from "../server/boot";
import { createServer } from "../server/server";

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length > 0) {
    rmSync(dirs.pop() as string, { recursive: true, force: true });
  }
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "kwiva-maintenance-"));
  dirs.push(dir);
  return dir;
}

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

function serve(store: MaintenanceStore, internalSecret?: string) {
  const controller = defineController({
    middleware: [
      maintenance({
        store,
        allow: ["10.9.9.9"],
        ...(internalSecret === undefined ? {} : { internalSecret }),
      }),
    ],
    routes: (api) => {
      api.get("/", (ctx) => ctx.text("home"));
      api.get("/health", (ctx) => ctx.text("healthy"));
      api.get("/panel/ops", (ctx) => ctx.text("panel"));
    },
  });
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx: appContext(),
    controllers: [{ name: "OpsController", controller }],
  });
  return server;
}

const DOWN: MaintenanceState = {
  enabled: true,
  message: "Upgrading the database",
  retryAfter: 120,
};

const get = (path = "/", headers: Record<string, string> = {}) =>
  new Request(`http://localhost${path}`, { headers });

describe("maintenance middleware", () => {
  test("passes through when the flag is off or absent", async () => {
    const store = fileMaintenanceStore(join(tempDir(), "maintenance.json"));
    const server = serve(store);
    expect((await server.handle(get())).status).toBe(200);
    await store.write({ enabled: false });
    expect((await server.handle(get())).status).toBe(200);
  });

  test("answers 503 with Retry-After and the state message", async () => {
    const store = fileMaintenanceStore(join(tempDir(), "maintenance.json"));
    await store.write(DOWN);
    const server = serve(store);
    const res = await server.handle(get());
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("120");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      maintenance: true,
      message: "Upgrading the database",
      retryAfter: 120,
    });
  });

  test("bypasses health probes and the Panel route", async () => {
    const store = fileMaintenanceStore(join(tempDir(), "maintenance.json"));
    await store.write(DOWN);
    const server = serve(store);
    expect((await server.handle(get("/health"))).status).toBe(200);
    expect((await server.handle(get("/panel/ops"))).status).toBe(200);
    expect((await server.handle(get("/"))).status).toBe(503);
  });

  test("bypasses configured IPs and CIDRs", async () => {
    const store = fileMaintenanceStore(join(tempDir(), "maintenance.json"));
    await store.write({ ...DOWN, allow: ["10.1.0.0/16"] });
    const server = serve(store);
    const allowed = await server.handle(
      get("/", { "x-forwarded-for": "10.1.2.3" })
    );
    expect(allowed.status).toBe(200);
    const denied = await server.handle(
      get("/", { "x-forwarded-for": "10.2.2.3" })
    );
    expect(denied.status).toBe(503);
    const optionAllowed = await server.handle(
      get("/", { "x-forwarded-for": "10.9.9.9" })
    );
    expect(optionAllowed.status).toBe(200);
  });

  test("bypasses a valid signed internal call", async () => {
    const store = fileMaintenanceStore(join(tempDir(), "maintenance.json"));
    await store.write(DOWN);
    const secret = "internal-secret";
    const server = serve(store, secret);
    const signedPath = await signedUrl("/", {}, { secret, expires: 60 });
    expect((await server.handle(get(signedPath))).status).toBe(200);
    const unsigned = signedPath.replace(/signature=[0-9a-f]+/, "signature=00");
    expect((await server.handle(get(unsigned))).status).toBe(503);
  });

  test("negotiates HTML vs JSON", async () => {
    const store = fileMaintenanceStore(join(tempDir(), "maintenance.json"));
    await store.write(DOWN);
    const server = serve(store);
    const html = await server.handle(
      get("/", { accept: "text/html,application/xhtml+xml" })
    );
    expect(html.status).toBe(503);
    expect(html.headers.get("content-type")).toContain("text/html");
    expect(await html.text()).toContain("Upgrading the database");

    const json = await server.handle(get("/", { accept: "application/json" }));
    expect(json.headers.get("content-type")).toContain("application/json");
  });
});

describe("maintenance stores", () => {
  test("file store round-trips write/read/clear", async () => {
    const store = fileMaintenanceStore(join(tempDir(), "maintenance.json"));
    expect(await store.read()).toBeUndefined();
    await store.write(DOWN);
    expect(await store.read()).toEqual(DOWN);
    await store.clear();
    expect(await store.read()).toBeUndefined();
  });
});
