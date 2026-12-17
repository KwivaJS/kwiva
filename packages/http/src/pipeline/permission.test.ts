// Route permission enforcement through the auth-installed AppContext seam.

import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger, type AppContext } from "@kwivajs/core";

import { defineController } from "../controller/define-controller";
import { bootApp } from "../server/boot";
import { createServer } from "../server/server";

function bootWith(allow: boolean | undefined) {
  const appCtx = createAppContext(
    { app: { name: "permission-test" } } as never,
    {},
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
  if (allow !== undefined) {
    appCtx.permissions = { can: () => allow };
  }
  const controller = defineController({
    routes: (api) => {
      api.get("/guarded", {
        permission: "posts.read",
        handler: () => ({ ok: true }),
      });
      api.get("/open", () => ({ ok: true }));
    },
  });
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx,
    controllers: [{ name: "PostsController", controller }],
  });
  return { server, appCtx };
}

function boot(allow: boolean | undefined) {
  return bootWith(allow).server;
}

describe("route permissions", () => {
  test("denies when the installed checker refuses", async () => {
    const server = boot(false);
    const response = await server.handle(
      new Request("http://localhost/guarded")
    );
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("FORBIDDEN");
  });

  test("allows when the checker approves", async () => {
    const server = boot(true);
    const response = await server.handle(
      new Request("http://localhost/guarded")
    );
    expect(response.status).toBe(200);
  });

  test("routes without a permission are unaffected", async () => {
    const server = boot(false);
    const response = await server.handle(new Request("http://localhost/open"));
    expect(response.status).toBe(200);
  });

  test("absence of a checker preserves legacy behavior", async () => {
    const server = boot(undefined);
    const response = await server.handle(
      new Request("http://localhost/guarded")
    );
    expect(response.status).toBe(200);
  });

  test("a checker installed after mounting is still enforced", async () => {
    const { server, appCtx } = bootWith(undefined);
    appCtx.permissions = { can: () => false };
    const response = await server.handle(
      new Request("http://localhost/guarded")
    );
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("FORBIDDEN");
  });
});
