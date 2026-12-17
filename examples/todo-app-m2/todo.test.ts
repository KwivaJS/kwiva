// todo-app-m2 smoke test — the M2 data layer end to end: defineModel,
// scopes, CRUD, and the auto-exposed REST specs (mounted at M3).
import { describe, expect, test } from "bun:test";

import { configureDatabase, closeDatabase, resetRegistry } from "@kwivajs/data";
import { restRoutes } from "@kwivajs/data";
import { Todo } from "./src/app/models/todo";

describe("todo-app-m2", () => {
  test("CRUD + scopes + REST specs", async () => {
    resetRegistry();
    Todo.bindName("Todo");
    configureDatabase({ driver: "pglite" });
    const { syncTestSchema } = await import("./support");
    await syncTestSchema();
    try {
      await Todo.create({ title: "Write docs" });
      await Todo.create({ title: "Ship M2", done: true });
      expect(await Todo.count()).toBe(2);
      expect((await Todo.active().get()).length).toBe(1);
      const routes = restRoutes(Todo as never);
      expect(routes.map((r) => `${r.method} ${r.path}`)).toEqual([
        "GET /api/todos",
        "GET /api/todos/:id",
        "POST /api/todos",
        "PATCH /api/todos/:id",
        "DELETE /api/todos/:id",
      ]);
      const created = await routes
        .find((r) => r.method === "POST")!
        .handler({
          params: {},
          query: {},
          body: { title: "Via REST" },
          access: { actor: "test-user" },
        });
      expect(created.status).toBe(201);
      expect(await Todo.count()).toBe(3);
    } finally {
      await closeDatabase();
      resetRegistry();
    }
  });
});
