// withApp — lifecycle harness (ADR-0024).
//
// Default `db: true` wires the fresh-PGLite-per-test lifecycle and the
// auto REST routes; `db: false` skips it. Teardown resets the client
// singleton, so back-to-back `withApp` calls stay hermetic. Nested
// calls throw.

import { describe, expect, test } from "bun:test";
import type { UnitRegistry } from "@kwivajs/core";
import { defineController } from "@kwivajs/http";
import { dirname, join } from "node:path";

import type { BootedRoot } from "../boot/boot-app-root";
import {
  createHttpHelpers,
  runWithApp,
  withApp,
  type WithAppDeps,
} from "./with-app";

const ROOT = join(dirname(import.meta.dir), "tests", "fixtures", "app");

// One PGLite boot takes ~5s on a loaded workspace; two in a single test can
// exceed Bun's default 5s per-test timeout. This mirrors the explicit timeout
// in data's file-backed PGLite integration test.
const BOOT_TIMEOUT = 30_000;

describe("withApp", () => {
  test(
    "creates todos through the in-process client and reads them back",
    async () => {
      await withApp(
        async (ctx) => {
          expect(ctx.server).toBeDefined();
          const todos = (
            ctx.client as unknown as {
              TodosController: {
                create(args: {
                  body: { title: string };
                }): Promise<{ title: string }>;
                list(): Promise<Array<{ title: string }>>;
              };
            }
          ).TodosController;
          const created = await todos.create({ body: { title: "Ship v1" } });
          expect(created.title).toBe("Ship v1");

          const listed = await todos.list();
          expect(listed.map((row) => row.title)).toEqual(["Ship v1"]);
        },
        { cwd: ROOT }
      );
    },
    BOOT_TIMEOUT
  );

  test(
    "db: false boots without the database lifecycle",
    async () => {
      await withApp(() => undefined, { cwd: ROOT, db: false });
    },
    BOOT_TIMEOUT
  );

  test(
    "teardown resets between sequential calls",
    async () => {
      const todos = (ctx: unknown) =>
        (ctx as { client: { TodosController: unknown } }).client
          .TodosController as unknown as {
          create(args: { body: { title: string } }): Promise<unknown>;
          list(): Promise<unknown[]>;
        };
      await withApp(
        async (ctx) => {
          await todos(ctx).create({ body: { title: "one" } });
        },
        { cwd: ROOT }
      );
      await withApp(
        async (ctx) => {
          const listed = await todos(ctx).list();
          expect(listed).toEqual([]);
        },
        { cwd: ROOT }
      );
    },
    BOOT_TIMEOUT
  );

  test(
    "nested withApp throws",
    async () => {
      await withApp(async () => {
        await expect(
          withApp(() => undefined, { cwd: ROOT })
        ).rejects.toThrowError(/nested withApp/);
      });
    },
    BOOT_TIMEOUT
  );
});

describe("withApp http verb helpers", () => {
  test(
    "http.get / http.post hit routes in-process without a port",
    async () => {
      await withApp(
        async (ctx) => {
          const listed = await ctx.http.get("/todos");
          expect(listed.status).toBe(200);

          const created = await ctx.http.post("/todos", {
            body: JSON.stringify({ title: "Via helper" }),
            headers: { "content-type": "application/json" },
          });
          expect(created.status).toBe(200);

          const after = (await (await ctx.http.get("/todos")).json()) as Array<{
            title: string;
          }>;
          expect(after.some((row) => row.title === "Via helper")).toBe(true);
        },
        { cwd: ROOT }
      );
    },
    BOOT_TIMEOUT
  );
});

describe("withApp nesting", () => {
  test(
    "nesting: 'reuse' joins the active boot without a second teardown",
    async () => {
      await withApp(
        async (outer) => {
          await withApp(
            async (inner) => {
              expect(inner.server).toBe(outer.server);
              expect(inner.client).toBe(outer.client);
              const res = await inner.http.get("/todos");
              expect(res.status).toBe(200);
            },
            { cwd: ROOT, nesting: "reuse" }
          );
        },
        { cwd: ROOT }
      );
      // A subsequent top-level call is a fresh boot.
      await withApp(
        async (ctx) => {
          const res = await ctx.http.get("/todos");
          expect(res.status).toBe(200);
        },
        { cwd: ROOT }
      );
    },
    BOOT_TIMEOUT
  );

  test("createHttpHelpers works with a standalone handler", async () => {
    const http = createHttpHelpers(
      (request) => Promise.resolve(new Response(new URL(request.url).pathname)),
      "http://example.test"
    );
    expect(await (await http.get("/standalone")).text()).toBe("/standalone");
  });
});

describe("withApp injection seams", () => {
  test(
    "resolve and decorate options reach the booted app (ADR-0138)",
    async () => {
      const controller = defineController({
        routes: (api) => {
          api.get("/injected", (ctx) => ({
            requestId: (ctx as never as Record<string, unknown>)["requestId"],
          }));
        },
      });
      await withApp(
        async (ctx) => {
          const res = await ctx.http.get("/injected");
          expect(res.status).toBe(200);
          expect(await res.json()).toEqual({ requestId: "req-2" });
        },
        {
          cwd: ROOT,
          db: false,
          decorate: { marker: "decorated" },
          resolve: { requestId: () => "req-2" },
          extraControllers: [{ name: "InjectedController", controller }],
        }
      );
    },
    BOOT_TIMEOUT
  );
});

/** A minimal BootedRoot for lifecycle tests that do not need a real app. */
function fakeBoot(overrides: Partial<BootedRoot> = {}): BootedRoot {
  const server: BootedRoot["server"] = {
    port: 0,
    url: "http://localhost",
    start: async () => server,
    stop: async () => undefined,
    shutdown: async () => undefined,
    handle: async () => new Response("ok"),
    mountFetch: () => server,
    setFallback: () => server,
  };
  return {
    server,
    registry: {} as unknown as UnitRegistry,
    config: {},
    manifest: [],
    models: [],
    appUnits: {},
    kernel: {
      dispose: async () => undefined,
    } as unknown as BootedRoot["kernel"],
    shutdown: async () => undefined,
    ...overrides,
  };
}

const fakeDeps: WithAppDeps = {
  boot: async () => fakeBoot(),
  setupDb: async () => undefined,
};

describe("withApp lifecycle recovery", () => {
  test("a teardown throw does not poison later withApp calls", async () => {
    const failing: WithAppDeps = {
      ...fakeDeps,
      boot: async () =>
        fakeBoot({
          shutdown: async () => {
            throw new Error("teardown boom");
          },
        }),
    };
    await expect(
      runWithApp(() => undefined, { db: false, routes: {} }, failing)
    ).rejects.toThrow("teardown boom");

    let ran = false;
    await runWithApp(
      () => {
        ran = true;
      },
      { db: false, routes: {} },
      fakeDeps
    );
    expect(ran).toBe(true);
  });

  test(
    "teardown drains pending waitUntil work",
    async () => {
      let drained = false;
      const controller = defineController({
        routes: (api) => {
          api.get("/slow", (ctx) => {
            (
              ctx as unknown as {
                waitUntil(promise: Promise<unknown>): void;
              }
            ).waitUntil(
              new Promise<void>((resolve) => {
                setTimeout(() => {
                  drained = true;
                  resolve();
                }, 20);
              })
            );
            return { ok: true };
          });
        },
      });
      await withApp(
        async (ctx) => {
          const res = await ctx.http.get("/slow");
          expect(res.status).toBe(200);
        },
        {
          cwd: ROOT,
          db: false,
          extraControllers: [{ name: "SlowController", controller }],
        }
      );
      // `server.stop()` would return before the timer; `shutdown()` waits.
      expect(drained).toBe(true);
    },
    BOOT_TIMEOUT
  );
});
