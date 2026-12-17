// Composition root — registry, database, transports, event wiring, boot.
// App code imports only `@kwivajs/*`; schemas come from `@kwivajs/http`'s `v`.

import { createAppContext, createLogger } from "@kwivajs/core";
import { configureDatabase, migrate, resetRegistry } from "@kwivajs/data";
import { bootApp, createServer, type AppServer } from "@kwivajs/http";
import { MemoryTransport, resetTransport, setTransport } from "@kwivajs/mail";

import { migrations } from "../database/migrations";
import { Todo } from "../app/models/todo";
import { TodoController } from "../app/controllers/todo";
import { getEventBus, installEventBus } from "@kwivajs/events";
import { NotifyTeamListener } from "../app/listeners/notify-team";

export interface TodoServer {
  server: AppServer;
  transport: MemoryTransport;
}

export interface TodoServerOptions {
  /** PGLite persistence directory. Omit for in-memory (tests). */
  dataDir?: string;
}

/** Boot the todo app (registered, but not listening — tests use `handle`). */
export async function createTodoServer(
  options: TodoServerOptions = {}
): Promise<TodoServer> {
  resetRegistry();
  resetTransport();
  Todo.bindName("Todo");
  configureDatabase({
    driver: "pglite",
    ...(options.dataDir !== undefined ? { dataDir: options.dataDir } : {}),
  });
  await migrate(migrations);
  const transport = new MemoryTransport();
  setTransport(transport);
  const logger = createLogger({ level: "error" });
  const appCtx = createAppContext(
    { app: { name: "todo-app-m3" } } as never,
    {},
    { started: true },
    {},
    {},
    logger
  );
  // This early example assembles by hand, so it mounts its listener explicitly.
  installEventBus();
  NotifyTeamListener.attach(getEventBus(), {
    ctx: appCtx,
    name: "NotifyTeamListener",
  });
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
export async function startTodoServer(
  port = 3000,
  options: TodoServerOptions = { dataDir: "./var/pgdata" }
): Promise<TodoServer> {
  const booted = await createTodoServer(options);
  await booted.server.start(port);
  return booted;
}

if (import.meta.main) {
  const booted = await startTodoServer(3000);
  console.debug("App booted on PORT: ", booted.server.port);
  const stop = (): void => {
    void booted.server.shutdown().then(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
