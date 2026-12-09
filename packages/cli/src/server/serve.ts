// `startApp` — the app-owned production-ish entry point (R-10).
//
// The orchestration lives in the shared boot seam (`@kwiva/testing/boot`,
// ADR-0024); the CLI only adds the listen step. App code imports `@kwiva/cli`
// here, never an engine. Production deployment polish (health checks, assets)
// belongs to R-13.

import { bootAppFromRoot } from "@kwiva/testing/boot";

/** Options for `startApp`. */
export interface StartAppOptions {
  /** App root (default `process.cwd()`). */
  readonly root?: string;
  /** Port to listen on (default `PORT` env or 3000). */
  readonly port?: number;
  /** App name carried into assembly (default `"app"`). */
  readonly name?: string;
  /** Bun.serve limits overriding `src/config/server.ts`. */
  readonly serverLimits?: import("@kwiva/http").ServerLimits;
}

/** A listening app with a coordinated shutdown handle. */
export interface StartedApp {
  readonly url: string;
  readonly port: number;
  /** Drain, dispose and close in order (ADR-0137). */
  close(): Promise<void>;
  shutdown(): Promise<void>;
}

/** Assemble, boot, listen, and return a handle. Does not build client assets. */
export async function startApp(
  options: StartAppOptions = {}
): Promise<StartedApp> {
  const root = options.root ?? process.cwd();
  const port = options.port ?? Number(process.env["PORT"] ?? 3000);
  const booted = await bootAppFromRoot({
    root,
    port,
    name: options.name ?? "app",
    ...(options.serverLimits === undefined
      ? {}
      : { serverLimits: options.serverLimits }),
  });
  await booted.server.start(port);
  const shutdown = () => booted.shutdown();
  return {
    url: `http://localhost:${String(booted.server.port)}`,
    port: booted.server.port,
    close: shutdown,
    shutdown,
  };
}
