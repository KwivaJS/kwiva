// harness.integration — end-to-end: factory + in-process client.
//
// `defineFactory` (owned by `@kwivajs/data`, F-DX-04) builds rows against
// the harness-managed PGLite; the in-process client reads them back.

import { describe, expect, test } from "bun:test";
import { dirname, join } from "node:path";

import { defineFactory, withApp } from "../../index";
import { Todo } from "../fixtures/app/src/app/models/todo";

const ROOT = join(dirname(import.meta.dir), "fixtures", "app");

describe("harness integration", () => {
  test("factory-built rows are visible through the in-process client", async () => {
    const factory = defineFactory(
      Todo as never,
      () =>
        ({
          title: "factory todo",
          done: false,
        }) as never
    );
    await withApp(
      async (ctx) => {
        await factory.createMany(3);
        const todos = (
          ctx.client as unknown as {
            TodosController: { list(): Promise<unknown[]> };
          }
        ).TodosController;
        const listed = await todos.list();
        expect(listed).toHaveLength(3);
      },
      { cwd: ROOT }
    );
  });
});
