// Composition root — registry, database, transports, event wiring, boot.
// App code imports only `@kwiva/*`; schemas come from `@kwiva/http`'s `v`.

import { createAppContext, createLogger } from "@kwiva/core";
import { configureDatabase, registerModel, resetRegistry } from "@kwiva/data";
import { bootApp, createServer, type AppServer } from "@kwiva/http";
import { MemoryTransport, resetTransport, setTransport } from "@kwiva/mail";

import { Todo } from "../app/models/todo";
import { TodoController } from "../app/controllers/todo";
import { TodoCreatedEvent } from "../app/events/todo-created";
import { TodoMail, type TodoNotice } from "../app/mail/todo-mail";
import { NOTIFY_TO } from "../app/controllers/todo";

export interface TodoServer {
  server: AppServer;
  transport: MemoryTransport;
}

/** Boot the todo app (registered, but not listening — tests use `handle`). */
export function createTodoServer(): TodoServer {
  resetRegistry();
  resetTransport();
  registerModel("Todo", Todo as never);
  configureDatabase({ driver: "pglite" });
  const transport = new MemoryTransport();
  setTransport(transport);
  // Decoupled side effect: the controller emits, this subscriber notifies.
  TodoCreatedEvent.on("notify", async (event: TodoNotice) => {
    await TodoMail.send(NOTIFY_TO, event);
  });
  const logger = createLogger({ level: "error" });
  const appCtx = createAppContext(
    { app: { name: "todo-app-m3" } } as never,
    {},
    { started: true },
    {},
    {},
    logger
  );
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx,
    controllers: [{ name: "TodoController", controller: TodoController }],
    models: [Todo as unknown as object],
    openAPI: {
      title: "Todo M3",
      version: "0.0.1",
      description: "Kwiva M3 example: todos over HTTP with events + mail.",
      scalar: { withDefaultFonts: false },
    },
  });
  return { server, transport };
}

/** Boot and listen (dev entry: `bun src/bootstrap/server.ts`). */
export async function startTodoServer(port = 3000): Promise<TodoServer> {
  const booted = createTodoServer();
  await booted.server.start(port);
  return booted;
}

if (import.meta.main) {
  const booted = await startTodoServer(3000);
  process.on("SIGINT", () => {
    void booted.server.stop().then(() => process.exit(0));
  });
}
