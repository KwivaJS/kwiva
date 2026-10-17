// Commands — `kwiva dev` / `build` / `test` (M4, batch 4.1).
//
// `dev` supervises a child server (`.kwiva/serve.gen.ts` → `bootDevServer`):
// server-file changes respawn the child, UI/config changes only rebuild the
// bundle — every rebuild bumps the generation the browser watches over SSE,
// so the tab reloads in both cases (full reload, Laravel-parity). `build`
// emits the production bundle; `test` passes through to `bun test`.
// Remaining commands (`make:*`, `migrate`, …) land in M8.

import { watch } from "node:fs";

import { buildClientBundle } from "./build";
import { bumpGeneration, emitServeFile } from "./dev";

/** Options for `kwiva dev`. */
export interface DevCommandOptions {
  port?: number;
}

/** Options for `kwiva build`. */
export interface BuildCommandOptions {
  outDir?: string;
  minify?: boolean;
}

function serveFile(root: string): string {
  return `${root}/src/.kwiva/serve.gen.ts`.split("\\").join("/");
}

/** True for UI-only changes (rebuild, no respawn). */
export function isClientOnlyChange(relativePath: string): boolean {
  const normalized = relativePath.split("\\").join("/");
  if (!normalized.startsWith("src/")) return false;
  if (normalized.startsWith("src/.kwiva/")) return false;
  if (normalized.startsWith("src/ui/")) return true;
  if (normalized === "src/config/client.ts") return true;
  if (normalized === "src/config/client.tsx") return true;
  return false;
}

/** Ignore generated output (breaks watch loops). */
export function isIgnorableChange(relativePath: string): boolean {
  const normalized = relativePath.split("\\").join("/");
  return (
    normalized.startsWith("src/.kwiva/") ||
    normalized.startsWith("dist/") ||
    normalized.startsWith("node_modules/")
  );
}

/** `kwiva dev` — build, serve, watch. Runs until killed. */
export async function devCommand(
  root: string,
  options: DevCommandOptions = {}
): Promise<void> {
  const port = options.port ?? 3000;
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  mkdirSync(join(root, "src", ".kwiva"), { recursive: true });
  writeFileSync(serveFile(root), emitServeFile());
  await buildClientBundle(root);
  bumpGeneration(`${root}/src/.kwiva/dist`.split("\\").join("/"));

  let child: ReturnType<typeof Bun.spawn> | undefined;
  const spawnChild = (): void => {
    child = Bun.spawn(["bun", serveFile(root), root, String(port)], {
      stdio: ["inherit", "inherit", "inherit"],
    });
  };
  const killChild = async (): Promise<void> => {
    if (child === undefined) return;
    const proc = child;
    child = undefined;
    proc.kill("SIGTERM");
    await proc.exited.catch(() => undefined);
  };
  const stop = async (): Promise<void> => {
    await killChild();
    process.exit(0);
  };
  process.on("SIGINT", () => void stop());
  process.on("SIGTERM", () => void stop());

  spawnChild();

  let rebuilding = false;
  let pendingRespawn = false;
  const changed = new Set<string>();
  const flush = async (): Promise<void> => {
    if (rebuilding) {
      pendingRespawn = true;
      return;
    }
    rebuilding = true;
    try {
      const paths = [...changed];
      changed.clear();
      const respawn = paths.some((path) => !isClientOnlyChange(path));
      await buildClientBundle(root);
      bumpGeneration(`${root}/src/.kwiva/dist`.split("\\").join("/"));
      if (respawn) {
        await killChild();
        spawnChild();
      }
    } catch (error: unknown) {
      console.error(
        `[kwiva dev] rebuild failed: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      rebuilding = false;
      if (pendingRespawn) {
        pendingRespawn = false;
        void flush();
      }
    }
  };

  let debounce: ReturnType<typeof setTimeout> | undefined;
  const watcher = watch(
    `${root}/src`.split("\\").join("/"),
    { recursive: true },
    (_event, filename) => {
      if (typeof filename !== "string") return;
      const relative = `src/${filename}`.split("\\").join("/");
      if (isIgnorableChange(relative)) return;
      changed.add(relative);
      if (debounce !== undefined) clearTimeout(debounce);
      debounce = setTimeout(() => {
        debounce = undefined;
        void flush();
      }, 150);
    }
  );
  void watcher;
  await new Promise<never>(() => undefined);
}

/** `kwiva build` — route tree + minified client bundle into `dist/`. */
export async function buildCommand(
  root: string,
  options: BuildCommandOptions = {}
): Promise<{ outFile: string; routes: number; pages: number }> {
  const outDir = options.outDir ?? `${root}/dist`.split("\\").join("/");
  const built = await buildClientBundle(root, {
    outDir: `${outDir}/client`.split("\\").join("/"),
    minify: options.minify ?? true,
  });
  console.log(
    `kwiva build → ${built.outFile} (${String(built.tree.routes)} routes, ${String(built.tree.pages)} pages)`
  );
  return {
    outFile: built.outFile,
    routes: built.tree.routes,
    pages: built.tree.pages,
  };
}

/** `kwiva test` — pass through to `bun test` in the app root. */
export async function testCommand(
  root: string,
  args: ReadonlyArray<string> = []
): Promise<void> {
  const proc = Bun.spawn(["bun", "test", ...args], {
    cwd: root,
    stdio: ["inherit", "inherit", "inherit"],
  });
  const code = await proc.exited;
  if (code !== 0) process.exit(code);
}

const HELP = `kwiva — the Kwiva CLI (M4: dev/build/test; full suite lands in M8)

  kwiva dev [--port <n>]   start the dev server (default port 3000)
  kwiva build [--out <dir>] emit the production client bundle
  kwiva test [-- <args>]    run bun test in the app root
  kwiva help               print this help
`;

/** Parse argv (`kwiva <command> [...]`) and run. */
export async function main(argv: ReadonlyArray<string>): Promise<void> {
  const [command, ...rest] = argv;
  const root = process.cwd();
  if (command === undefined || command === "help" || command === "--help") {
    console.log(HELP);
    return;
  }
  if (command === "dev") {
    let port = 3000;
    const flag = rest.indexOf("--port");
    if (flag !== -1) {
      const value = Number(rest[flag + 1]);
      if (!Number.isInteger(value) || value < 1) {
        console.error("kwiva dev: --port must be a positive integer");
        process.exit(1);
      }
      port = value;
    }
    await devCommand(root, { port });
    return;
  }
  if (command === "build") {
    let outDir: string | undefined;
    const flag = rest.indexOf("--out");
    if (flag !== -1) outDir = rest[flag + 1];
    await buildCommand(root, outDir === undefined ? {} : { outDir });
    return;
  }
  if (command === "test") {
    const separator = rest.indexOf("--");
    await testCommand(
      root,
      separator === -1 ? rest : rest.slice(separator + 1)
    );
    return;
  }
  console.error(`kwiva: unknown command ${JSON.stringify(command)}\n\n${HELP}`);
  process.exit(1);
}
