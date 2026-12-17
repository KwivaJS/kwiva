// bootAppFromRoot — shared boot seam (ADR-0024).
//
// Boots the fixture app root unlistened, with discovered controllers and
// pages mounted. The fixture has one controller (todos) and zero pages.

import { describe, expect, test } from "bun:test";
import { runWithContext } from "@kwivajs/core";
import {
  getDatabaseConfig,
  getKysely,
  type KyselyInstance,
} from "@kwivajs/data";
import { defineController, defineMiddleware } from "@kwivajs/http";
import { dirname, join } from "node:path";

import { bootAppFromRoot, resolvePageMiddleware } from "./boot-app-root";

const ROOT = join(dirname(import.meta.dir), "tests", "fixtures", "app");

describe("bootAppFromRoot", () => {
  test("boots unlistened with discovered controllers and a manifest", async () => {
    const boot = await bootAppFromRoot({ root: ROOT, name: "test" });
    try {
      expect(boot.appUnits.controllers).toBe(1);
      expect(boot.appUnits.pages).toBe(0);
      expect(boot.registry.controllers[0]?.name).toBe("TodosController");
      expect(boot.manifest.length).toBeGreaterThan(0);
      // The route is mounted; without a synced schema the data layer fails.
      const res = await boot.server.handle(
        new Request("http://localhost/todos")
      );
      expect(res.status).toBeGreaterThanOrEqual(400);
    } finally {
      await boot.shutdown();
    }
  }, 20_000);

  test("forwards OpenAPI and permission options to bootApp", async () => {
    const boot = await bootAppFromRoot({
      root: ROOT,
      name: "test",
      openAPI: { title: "Fixture API", version: "1.0.0" },
      enforceAutoRestPermissions: true,
    });
    try {
      const res = await boot.server.handle(
        new Request("http://localhost/openapi.json")
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { info?: { title?: string } };
      expect(body.info?.title).toBe("Fixture API");
    } finally {
      await boot.shutdown();
    }
  }, 20_000);

  test("accepts a page-middleware resolver without pages", async () => {
    const seen: string[] = [];
    const boot = await bootAppFromRoot({
      root: ROOT,
      name: "test",
      pageMiddleware: (pattern) => {
        seen.push(pattern);
        return pattern === "/todos"
          ? [defineMiddleware(async () => undefined)]
          : undefined;
      },
    });
    try {
      expect(boot.appUnits.pages).toBe(0);
      expect(seen).toEqual([]);
    } finally {
      await boot.shutdown();
    }
  }, 20_000);
});

describe("resolvePageMiddleware", () => {
  const middleware = defineMiddleware(async () => undefined);
  const fromOption = () => [middleware];
  const fromApp = () => [middleware];
  const configMiddleware = () => [middleware];
  const config = { pages: { middleware: configMiddleware } };

  test("precedence is boot option > app declaration > config section", () => {
    expect(
      resolvePageMiddleware(
        { pageMiddleware: fromOption },
        { pageMiddleware: fromApp },
        config
      )
    ).toBe(fromOption);
    expect(resolvePageMiddleware({}, { pageMiddleware: fromApp }, config)).toBe(
      fromApp
    );
    expect(resolvePageMiddleware({}, {}, config)).toBe(configMiddleware);
    expect(resolvePageMiddleware({}, {}, {})).toBeUndefined();
  });
});

describe("bootAppFromRoot openAPI config", () => {
  test("src/config/openapi.ts { enabled: false } disables OpenAPI", async () => {
    const { mkdtemp } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const tmp = await mkdtemp(join(tmpdir(), "kwiva-openapi-"));
    await Bun.write(
      join(tmp, "src", "config", "openapi.ts"),
      "export default { enabled: false };\n"
    );
    const boot = await bootAppFromRoot({ root: tmp, name: "test" });
    try {
      const res = await boot.server.handle(
        new Request("http://localhost/openapi.json")
      );
      expect(res.status).toBe(404);
    } finally {
      await boot.shutdown();
    }
  }, 20_000);

  test("explicit openAPI arg wins over src/config/openapi.ts", async () => {
    const { mkdtemp } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const tmp = await mkdtemp(join(tmpdir(), "kwiva-openapi-"));
    await Bun.write(
      join(tmp, "src", "config", "openapi.ts"),
      "export default { enabled: false };\n"
    );
    const boot = await bootAppFromRoot({
      root: tmp,
      name: "test",
      openAPI: { enabled: true },
    });
    try {
      const res = await boot.server.handle(
        new Request("http://localhost/openapi.json")
      );
      expect(res.status).toBe(200);
    } finally {
      await boot.shutdown();
    }
  }, 20_000);
});

describe("bootAppFromRoot injection seams", () => {
  test("applies app resolvers to the request context (ADR-0138)", async () => {
    const controller = defineController({
      routes: (api) => {
        api.get("/injected", (ctx) => ({
          requestId: (ctx as never as Record<string, unknown>)["requestId"],
        }));
      },
    });
    const boot = await bootAppFromRoot({
      root: ROOT,
      name: "test",
      configureDb: false,
      resolve: { requestId: () => "req-1" },
      extraControllers: [{ name: "InjectedController", controller }],
    });
    try {
      const res = await boot.server.handle(
        new Request("http://localhost/injected")
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ requestId: "req-1" });
    } finally {
      await boot.shutdown();
    }
  }, 20_000);
});

describe("bootAppFromRoot partial failure", () => {
  test("cleans up the kernel and database when assembly throws", async () => {
    const duplicate = defineController({
      routes: (api) => {
        api.get("/dup", { name: "same", handler: () => "a" });
        api.get("/dup", { name: "same", handler: () => "b" });
      },
    });
    await expect(
      bootAppFromRoot({
        root: ROOT,
        name: "test",
        extraControllers: [
          { name: "DuplicateController", controller: duplicate },
        ],
      })
    ).rejects.toThrow(/duplicate route id/);
    // The half-booted database was released, not left process-global.
    expect(getDatabaseConfig()).toBeUndefined();
    // And the process is still usable for a later boot.
    const boot = await bootAppFromRoot({ root: ROOT, name: "test" });
    await boot.shutdown();
  });
});

describe("bootAppFromRoot app-owned database", () => {
  test("two apps boot with different database handles in one process", async () => {
    const { mkdtemp } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const firstRoot = await mkdtemp(join(tmpdir(), "kwiva-db-a-"));
    const secondRoot = await mkdtemp(join(tmpdir(), "kwiva-db-b-"));
    for (const [root, dir] of [
      [firstRoot, join(firstRoot, "var", "pg-a")],
      [secondRoot, join(secondRoot, "var", "pg-b")],
    ] as const) {
      await Bun.write(
        join(root, "src", "config", "database.ts"),
        `export default { driver: "pglite", dataDir: ${JSON.stringify(dir)} };\n`
      );
    }
    const first = await bootAppFromRoot({ root: firstRoot, name: "a" });
    const second = await bootAppFromRoot({ root: secondRoot, name: "b" });
    try {
      const a = first.kernel.appCtx as { database?: unknown };
      const b = second.kernel.appCtx as { database?: unknown };
      expect(a.database).toBeDefined();
      expect(b.database).toBeDefined();
      expect(a.database).not.toBe(b.database);
      // Row-level proof: a write in app A is invisible to app B.
      type ProbeDb = KyselyInstance<{ probe: { id: string } }>;
      const inScope = <T>(
        context: Parameters<typeof runWithContext>[0],
        fn: (db: ProbeDb) => Promise<T>
      ): Promise<T> =>
        runWithContext(context, () => fn(getKysely() as unknown as ProbeDb));
      const makeProbe = async (db: ProbeDb): Promise<void> => {
        await db.schema.createTable("probe").addColumn("id", "text").execute();
      };
      await inScope(first.kernel.appCtx, async (db) => {
        await makeProbe(db);
        await db.insertInto("probe").values({ id: "only-a" }).execute();
      });
      await inScope(second.kernel.appCtx, async (db) => {
        await makeProbe(db);
        expect(await db.selectFrom("probe").select("id").execute()).toEqual([]);
      });
    } finally {
      await second.shutdown();
      await first.shutdown();
    }
  }, 30_000);
});
