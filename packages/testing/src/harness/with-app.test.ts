// withApp — lifecycle harness (ADR-0024).
//
// Default `db: true` wires the fresh-PGLite-per-test lifecycle and the
// auto REST routes; `db: false` skips it. Teardown resets the client
// singleton, so back-to-back `withApp` calls stay hermetic. Nested
// calls throw.

import { describe, expect, test } from "bun:test";
import { defineController } from "@kwiva/http";
import { dirname, join } from "node:path";

import { createHttpHelpers, withApp } from "./with-app";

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
