// `startApp` — the app-owned production entry point (R-10).
//
// The orchestration lives in the shared boot seam (`@kwivajs/testing/boot`,
// ADR-0024); the CLI only adds the built client assets and the listen step.
// App code imports `@kwivajs/cli` here, never an engine.

import { bunJoinPath } from "@kwivajs/core/bun-native";
import { defineController } from "@kwivajs/http";
import { bootAppFromRoot } from "@kwivajs/testing/boot";

import { loadClientAssetManifest, registerAssetRoutes } from "./assets";
import { startAppRuntime } from "./app-runtime";

/** Options for `startApp`. */
export interface StartAppOptions {
  /** App root (default `process.cwd()`). */
  readonly root?: string;
  /** Port to listen on (default `PORT` env or 3000). */
  readonly port?: number;
  /** App name carried into assembly (default `"app"`). */
  readonly name?: string;
  /** Bun.serve limits overriding `src/config/server.ts`. */
  readonly serverLimits?: import("@kwivajs/http").ServerLimits;
  /**
   * Built client directory served under `/__kwiva/assets/`
   * (default `<root>/dist/client`, the `kwiva build` output).
   */
  readonly clientDir?: string;
}

/** A listening app with a coordinated shutdown handle. */
export interface StartedApp {
  readonly url: string;
  readonly port: number;
  /** Drain, dispose and close in order (ADR-0137). */
  close(): Promise<void>;
  shutdown(): Promise<void>;
}

/**
 * Assemble, boot, listen, and return a handle. Does not build client assets:
 * run `kwiva build` first (page-bearing apps), or point `clientDir` at an
 * existing bundle.
 */
export async function startApp(
  options: StartAppOptions = {}
): Promise<StartedApp> {
  const root = options.root ?? process.cwd();
  const port = options.port ?? Number(process.env["PORT"] ?? 3000);
  const clientDir =
    options.clientDir !== undefined && options.clientDir !== ""
      ? options.clientDir
      : bunJoinPath(root, "dist", "client");
  const assets = await loadClientAssetManifest(clientDir);
  const assetsController = defineController({
    routes: (api) => registerAssetRoutes(api, clientDir),
  });
  const booted = await bootAppFromRoot({
    root,
    port,
    name: options.name ?? "app",
    ...(options.serverLimits === undefined
      ? {}
      : { serverLimits: options.serverLimits }),
    ...(assets === undefined ? {} : { assets }),
    extraControllers: [
      { name: "ClientAssetsController", controller: assetsController },
    ],
  });
  await booted.server.start(port);
  // Production runs the scheduler and queue worker in-process; the durable
  // workflow worker stays separate (`kwiva workflows:work`) so replicas do
  // not each poll.
  const runtime = await startAppRuntime(booted.config, booted.registry, {
    ...(booted.jobsRuntime === undefined
      ? {}
      : { jobsRuntime: booted.jobsRuntime }),
  });
  const shutdown = async () => {
    await runtime.stop();
    await booted.shutdown();
  };
  return {
    url: `http://localhost:${String(booted.server.port)}`,
    port: booted.server.port,
    close: shutdown,
    shutdown,
  };
}
