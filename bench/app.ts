// Kwiva-only benchmark target. Mirrors the three core routes and the streamed
// response from SaltyAom/bun-http-framework-benchmark, plus Kwiva-specific
// application-level cases (middleware, validation, error, service access).
//
// This is an analysis artifact. It does not modify production source.

import {
  bindServiceName,
  createAppContext,
  createLogger,
  defineService,
  KwivaError,
  loadService,
  type ConfigDefinition,
} from "../packages/core/src/index.ts";
import {
  bootApp,
  createServer,
  defineController,
  defineMiddleware,
} from "../packages/http/src/index.ts";
import { ensureVideo, videoResponse } from "./shared.ts";

const PORT = Number(process.argv[2] ?? 3000);
await ensureVideo();

const PROFILE = process.env["BENCH_PROFILE"] ?? "minimal";

// `full` profile: a service plus real @kwivajs packages, so the driver can
// measure what they add to startup and request handling.
const extras =
  PROFILE === "full"
    ? await (async () => {
        const { createEventBus, defineEvent } = await import(
          "../packages/events/src/index.ts"
        );
        const { createStorage } = await import(
          "../packages/storage/src/index.ts"
        );
        const bus = createEventBus();
        const tick = defineEvent<{ n: number }>({ name: "bench.tick" });
        bus.register(tick);
        bus.on(tick, () => undefined);
        const storage = createStorage();
        return { bus, storage, tick };
      })()
    : undefined;

const noop = defineMiddleware(async (_ctx, next) => {
  await next();
});
const noop2 = defineMiddleware(async (_ctx, next) => {
  await next();
});
const noop3 = defineMiddleware(async (_ctx, next) => {
  await next();
});

const standardSchema = (validate: (value: unknown) => unknown) => ({
  "~standard": { version: 1 as const, vendor: "kwiva-bench", validate },
});

const validatedInput = {
  entries: {
    query: standardSchema((value) => {
      const record = value as Record<string, unknown>;
      if (typeof record["name"] !== "string") {
        return { issues: [{ message: "name must be a string" }] };
      }
      return { value: { name: record["name"] } };
    }),
  },
};

const BenchService = defineService(() => ({
  value: () => "ok",
}));
bindServiceName(BenchService, "BenchService");

const controller = defineController({
  prefix: "",
  routes: (api) => {
    // --- SaltyAom-equivalent core routes -----------------------------------
    api.get("/", {
      name: "ping",
      handler: (ctx) => ctx.text("Hi"),
    });
    api.get("/id/:id", {
      name: "query",
      handler: (ctx) => {
        ctx.header("x-powered-by", "benchmark");
        const name = (ctx.query as Record<string, unknown>)["name"] ?? "";
        return ctx.text(`${ctx.params.id ?? ""} ${String(name)}`);
      },
    });
    api.post("/json", {
      name: "body",
      handler: (ctx) => ctx.json(ctx.input.body),
    });
    api.get("/video", {
      name: "video",
      handler: () => videoResponse(),
    });

    // --- Kwiva application-level cases (disabled for raw-fair route matching) -
    if (process.env["BENCH_APP_LEVEL"] !== "0") {
      api.get("/middleware/1", {
        name: "middleware1",
        middleware: [noop],
        handler: (ctx) => ctx.text("ok"),
      });
      api.get("/middleware/3", {
        name: "middleware3",
        middleware: [noop, noop2, noop3],
        handler: (ctx) => ctx.text("ok"),
      });
      api.get("/validated", {
        name: "validated",
        input: validatedInput as never,
        handler: (ctx) => ctx.text("ok"),
      });
      api.get("/headers", {
        name: "headers",
        handler: (ctx) => {
          ctx.header("x-benchmark", "1");
          return ctx.text(ctx.cookies["theme"] ?? "none");
        },
      });
      api.get("/error", {
        name: "error",
        handler: () => {
          throw new KwivaError("NOT_FOUND", "Not found");
        },
      });
      api.get("/service", {
        name: "service",
        handler: async (ctx) => {
          if (extras !== undefined) {
            await extras.bus.emit(extras.tick, { n: 1 });
            await extras.storage.disk().put("bench/service.txt", "ok");
            await extras.storage.disk().get("bench/service.txt");
          }
          return ctx.text(loadService(BenchService).value());
        },
      });
    }

    // --- Realistic route table: 20 unrequested background routes -----------
    for (let i = 0; i < 20; i++) {
      api.get(`/background/${i}`, {
        name: `background${i}`,
        handler: (ctx) => ctx.text("ok"),
      });
    }
  },
});

const services = { BenchService: BenchService.create({} as never) };
const appCtx = createAppContext(
  {} as ConfigDefinition,
  services,
  {},
  {},
  {},
  createLogger({ level: "error" })
);

// Disable OpenAPI so the Kwiva route table matches raw targets (no /docs,
// /openapi.json, no manifest/JSON-schema work). Verified flag.
const DISABLE_OPENAPI = process.env["BENCH_OPENAPI"] !== "1";

const server = createServer({ port: PORT });
bootApp(server, {
  controllers: [{ name: "Bench", controller }],
  appCtx,
  resolvers: [],
  openAPI: DISABLE_OPENAPI ? { enabled: false } : {},
});
await server.start(PORT);

process.stdout.write(`READY ${server.port}\n`);
