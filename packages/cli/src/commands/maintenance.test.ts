// CLI maintenance round-trip: `kwiva down` / `up` / `maintenance:status`
// write the same flag the HTTP middleware reads (W4-06, ADR-0145).

import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAppContext, createLogger } from "@kwivajs/core";
import {
  bootApp,
  createServer,
  defineController,
  fileMaintenanceStore,
  maintenance,
  maintenanceFilePath,
} from "@kwivajs/http";

import { createOutput } from "../io/output";
import { run } from "../application/run";

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length > 0) {
    rmSync(dirs.pop() as string, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), "kwiva-cli-maintenance-"));
  dirs.push(dir);
  return dir;
}

async function cli(root: string, argv: string[]) {
  const output = createOutput({ buffer: true, color: false });
  // Commands resolve the app root from process.cwd(), like the real binary.
  const previous = process.cwd();
  process.chdir(root);
  try {
    const code = await run(argv, { root, output });
    return { code, text: output.text() };
  } finally {
    process.chdir(previous);
  }
}

function serve(root: string) {
  const controller = defineController({
    middleware: [
      maintenance({ store: fileMaintenanceStore(maintenanceFilePath(root)) }),
    ],
    routes: (api) => {
      api.get("/", (ctx) => ctx.text("home"));
    },
  });
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx: createAppContext(
      {} as never,
      {},
      {},
      {},
      {},
      createLogger({ level: "error" })
    ),
    controllers: [{ name: "HomeController", controller }],
  });
  return server;
}

describe("kwiva down/up/status", () => {
  test("round-trips the flag with the HTTP middleware", async () => {
    const root = tempRoot();
    const server = serve(root);
    expect((await server.handle(new Request("http://localhost/"))).status).toBe(
      200
    );

    const down = await cli(root, [
      "down",
      "--message=Upgrading",
      "--retry=120",
      "--allow=10.0.0.5",
    ]);
    expect(down.code).toBe(0);
    expect(existsSync(maintenanceFilePath(root))).toBe(true);
    const state = await fileMaintenanceStore(maintenanceFilePath(root)).read();
    expect(state).toMatchObject({
      enabled: true,
      message: "Upgrading",
      retryAfter: 120,
      allow: ["10.0.0.5"],
    });

    const blocked = await server.handle(new Request("http://localhost/"));
    expect(blocked.status).toBe(503);
    expect(blocked.headers.get("retry-after")).toBe("120");

    const status = await cli(root, ["maintenance:status", "--json"]);
    expect((JSON.parse(status.text) as { enabled: boolean }).enabled).toBe(
      true
    );

    const up = await cli(root, ["up"]);
    expect(up.code).toBe(0);
    expect(existsSync(maintenanceFilePath(root))).toBe(false);
    expect((await server.handle(new Request("http://localhost/"))).status).toBe(
      200
    );
  });

  test("status reports off when no flag exists", async () => {
    const root = tempRoot();
    const status = await cli(root, ["maintenance:status"]);
    expect(status.text).toContain("maintenance: off");
  });
});
