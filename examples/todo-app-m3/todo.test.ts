// todo-app-m3 — the M3 stack end to end: HTTP controller (valibot
// contracts via `@kwivajs/http`'s `v`), TodoCreated events, mail notices,
// and Scalar OpenAPI docs. App code imports only `@kwivajs/*`.
import { describe, expect, test } from "bun:test";

import { closeDatabase, resetRegistry } from "@kwivajs/data";
import { assertEmitted, fakeEvents, restoreEvents } from "@kwivajs/events";
import { resetTransport } from "@kwivajs/mail";

import { createTodoServer } from "./src/bootstrap/server";
import { TodoCreatedEvent } from "./src/app/events/todo-created";

interface TodoView {
  id: string;
  title: string;
  done: boolean;
}

describe("todo-app-m3", () => {
  test("CRUD over HTTP with events, mail, and OpenAPI docs", async () => {
    const { server, transport } = await createTodoServer();
    const seen: Array<{ id: string; title: string }> = [];
    const off = TodoCreatedEvent.on("test", (event) => {
      seen.push(event);
    });
    try {
      const createdRes = await server.handle(
        new Request("http://localhost/todos", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: "Write docs" }),
        })
      );
      expect(createdRes.status).toBe(201);
      const created = (await createdRes.json()) as TodoView;
      expect(created.title).toBe("Write docs");
      expect(created.done).toBe(false);

      // The controller emits; the server subscriber notifies.
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ id: created.id, title: "Write docs" });
      expect(TodoCreatedEvent.channelFor(seen[0]!)).toBe(`todos.${created.id}`);
      expect(transport.sent).toHaveLength(1);
      expect(transport.sent[0]?.to).toEqual(["team@example.com"]);
      expect(transport.sent[0]?.subject).toContain("Write docs");
      expect(transport.sent[0]?.from).toBe("Kwiva Todos <todos@example.com>");
      expect(transport.sent[0]?.attachments).toHaveLength(1);
      expect(transport.sent[0]?.attachments?.[0]?.filename).toBe("todo.txt");

      const listRes = await server.handle(
        new Request("http://localhost/todos")
      );
      expect(listRes.status).toBe(200);
      expect(((await listRes.json()) as TodoView[]).length).toBe(1);

      const getRes = await server.handle(
        new Request(`http://localhost/todos/${created.id}`)
      );
      expect(getRes.status).toBe(200);
      expect(((await getRes.json()) as TodoView).title).toBe("Write docs");

      const patchRes = await server.handle(
        new Request(`http://localhost/todos/${created.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ done: true }),
        })
      );
      expect(patchRes.status).toBe(200);
      expect(((await patchRes.json()) as TodoView).done).toBe(true);

      const deleteRes = await server.handle(
        new Request(`http://localhost/todos/${created.id}`, {
          method: "DELETE",
        })
      );
      expect(deleteRes.status).toBe(204);
      await deleteRes.arrayBuffer().catch(() => undefined);

      const missingRes = await server.handle(
        new Request(`http://localhost/todos/${created.id}`)
      );
      expect(missingRes.status).toBe(404);

      // Contracts still enforced by the Kwiva pipeline.
      const invalidRes = await server.handle(
        new Request("http://localhost/todos", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        })
      );
      expect(invalidRes.status).toBe(422);

      // OpenAPI: contracts, models, and Scalar docs.
      const specRes = await server.handle(
        new Request("http://localhost/openapi.json")
      );
      expect(specRes.status).toBe(200);
      const spec = (await specRes.json()) as {
        openapi: string;
        paths: Record<string, Record<string, Record<string, unknown>>>;
        components: { schemas: Record<string, { type: string }> };
      };
      expect(spec.openapi.startsWith("3.1.")).toBe(true);
      const post = spec.paths["/todos"]?.post as unknown as {
        operationId: string;
        requestBody: {
          content: Record<string, { schema: Record<string, unknown> }>;
        };
      };
      expect(post.operationId).toBe("TodoController.create");
      const schema = post.requestBody.content["application/json"]?.schema as {
        properties: Record<string, unknown>;
      };
      expect(schema.properties).toHaveProperty("title");
      expect(spec.components.schemas.Todo?.type).toBe("object");

      const docsRes = await server.handle(new Request("http://localhost/docs"));
      expect(docsRes.status).toBe(200);
      expect(docsRes.headers.get("content-type")).toContain("text/html");
      const html = await docsRes.text();
      expect(html.includes("scalar") || html.includes("api-reference")).toBe(
        true
      );
    } finally {
      off();
      await closeDatabase();
      resetRegistry();
      resetTransport();
    }
  });

  test("emissions are fakeable without delivery", async () => {
    fakeEvents(TodoCreatedEvent);
    try {
      await TodoCreatedEvent.emit({ id: "x", title: "Fake" });
      assertEmitted(TodoCreatedEvent, (event) => event.id === "x");
    } finally {
      restoreEvents();
    }
  });
});
