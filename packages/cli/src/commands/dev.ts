// `kwiva dev` — build, serve, watch (M4, batch 4.1).
//
// Supervises a child server (`.kwiva/serve.gen.ts` → `bootDevServer`):
// server-file changes respawn the child, UI/config changes only rebuild the
// bundle — every rebuild bumps the generation the browser watches over SSE,
// so the tab reloads in both cases (full reload, Laravel-parity).

import type { CommandIO } from "@kwivajs/core";
import { bunWriteText } from "@kwivajs/core/bun-native";

import { createOutput } from "../io/output";
import { buildClientBundle } from "../server/build";
import { bumpGeneration, emitServeFile } from "../server/dev";
import { isClientOnlyChange, isIgnorableChange } from "./watch";

/** Options for `kwiva dev`. */
export interface DevCommandOptions {
  port?: number;
  hostname?: string;
  maxRequestBodySize?: number;
  idleTimeout?: number;
  reusePort?: boolean;
  /** Proxy unmatched requests to this origin during development. */
  devProxy?: string;
  io?: CommandIO;
}

function limitsOf(options: DevCommandOptions): Record<string, unknown> {
  return {
    ...(options.hostname === undefined ? {} : { hostname: options.hostname }),
    ...(options.maxRequestBodySize === undefined
      ? {}
      : { maxRequestBodySize: options.maxRequestBodySize }),
    ...(options.idleTimeout === undefined
      ? {}
      : { idleTimeout: options.idleTimeout }),
    ...(options.reusePort === undefined
      ? {}
      : { reusePort: options.reusePort }),
  };
}

function serveFile(root: string): string {
  return `${root}/src/.kwiva/serve.gen.ts`.split("\\").join("/");
}

function distDir(root: string): string {
  return `${root}/src/.kwiva/dist`.split("\\").join("/");
}

/** Owns the child server process and the rebuild-on-change loop. */
class DevSupervisor {
  private child: ReturnType<typeof Bun.spawn> | undefined;
  private rebuilding = false;
  private pendingRespawn = false;
  private debounce: ReturnType<typeof setTimeout> | undefined;
  private readonly changed = new Set<string>();

  constructor(
    private readonly root: string,
    private readonly port: number,
    private readonly io: CommandIO = createOutput()
  ) {}

  start(): void {
    this.spawnChild();
  }

  async stop(): Promise<void> {
    await this.killChild();
    process.exit(0);
  }

  /**
   * Bun has no `watch` global (1.4), so poll `src` with Bun.Glob and
   * `Bun.file(...).stat()`. The first scan is a baseline; later scans report
   * new, changed, and removed files like the previous watcher did.
   */
  watch(): void {
    const base = `${this.root}/src`.split("\\").join("/");
    const glob = new Bun.Glob("**/*");
    const snapshot = new Map<string, { mtimeMs: number; size: number }>();
    let primed = false;
    let scanning = false;
    const scan = async (): Promise<void> => {
      if (scanning) return;
      scanning = true;
      try {
        const current = new Map<string, { mtimeMs: number; size: number }>();
        for await (const entry of glob.scan({ cwd: base, onlyFiles: true })) {
          const relative = entry.split("\\").join("/");
          const stat = await Bun.file(`${base}/${entry}`).stat();
          current.set(relative, {
            mtimeMs: stat.mtime.getTime(),
            size: stat.size,
          });
        }
        if (primed) {
          for (const [relative, meta] of current) {
            const before = snapshot.get(relative);
            if (
              before === undefined ||
              before.mtimeMs !== meta.mtimeMs ||
              before.size !== meta.size
            ) {
              this.onChange(`src/${relative}`);
            }
          }
          for (const relative of snapshot.keys()) {
            if (!current.has(relative)) this.onChange(`src/${relative}`);
          }
        }
        snapshot.clear();
        for (const [relative, meta] of current) snapshot.set(relative, meta);
        primed = true;
      } catch {
        // A transient scan error (e.g. a file replaced mid-stat) is retried.
      } finally {
        scanning = false;
      }
    };
    void scan();
    const timer = setInterval(() => void scan(), 250);
    void timer;
  }

  private spawnChild(): void {
    this.child = Bun.spawn(
      ["bun", serveFile(this.root), this.root, String(this.port)],
      { stdio: ["inherit", "inherit", "inherit"] }
    );
  }

  private async killChild(): Promise<void> {
    const proc = this.child;
    if (proc === undefined) return;
    this.child = undefined;
    proc.kill("SIGTERM");
    await proc.exited.catch(() => undefined);
  }

  private onChange(relative: string): void {
    if (isIgnorableChange(relative)) return;
    this.changed.add(relative);
    if (this.debounce !== undefined) clearTimeout(this.debounce);
    this.debounce = setTimeout(() => {
      this.debounce = undefined;
      void this.flush();
    }, 150);
  }

  private async flush(): Promise<void> {
    if (this.rebuilding) {
      this.pendingRespawn = true;
      return;
    }
    this.rebuilding = true;
    try {
      const paths = [...this.changed];
      this.changed.clear();
      const respawn = paths.some((path) => !isClientOnlyChange(path));
      await buildClientBundle(this.root);
      bumpGeneration(distDir(this.root));
      if (respawn) {
        await this.killChild();
        this.spawnChild();
      }
    } catch (error: unknown) {
      this.io.error(
        `[kwiva dev] rebuild failed: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      this.rebuilding = false;
      if (this.pendingRespawn) {
        this.pendingRespawn = false;
        void this.flush();
      }
    }
  }
}

/** `kwiva dev` — build, serve, watch. Runs until killed. */
export async function devCommand(
  root: string,
  options: DevCommandOptions = {}
): Promise<void> {
  await bunWriteText(
    serveFile(root),
    emitServeFile(limitsOf(options), options.devProxy)
  );
  await buildClientBundle(root);
  bumpGeneration(distDir(root));

  const supervisor = new DevSupervisor(
    root,
    options.port ?? 3000,
    options.io ?? createOutput()
  );
  process.on("SIGINT", () => void supervisor.stop());
  process.on("SIGTERM", () => void supervisor.stop());
  supervisor.start();
  supervisor.watch();
  await new Promise<never>(() => undefined);
}
