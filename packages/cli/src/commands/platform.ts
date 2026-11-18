// M11 platform commands — storage, search and MCP operations.
//
// These are thin CLI wrappers: the engine code lives in the owning packages,
// and configuration is loaded through the single `loadAppConfig` seam.

import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { discoverKind, KwivaError, type ConfigDefinition } from "@kwiva/core";
import {
  boundOf,
  configureDatabase,
  getDb,
  probeSearch,
  reindexSearch,
  searchCapability,
} from "@kwiva/data";
import {
  generateModelTools,
  registerMcpTool,
  type McpConfig,
  type McpTool,
  validateMcpConfig,
} from "@kwiva/mcp";
import { runStdio } from "@kwiva/mcp/server";
import { validateSearchConfig } from "@kwiva/search";
import {
  getStorage,
  initStorage,
  validateStorageConfig,
  type StorageConfig,
} from "@kwiva/storage";

import { loadAppConfig } from "../server/config-sections";

function text(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** `kwiva storage:sync <from> <to> [--prune] [--dry-run]`. */
export async function storageSyncCommand(
  root: string,
  from: string,
  to: string,
  flags: ReadonlyArray<string> = []
): Promise<void> {
  const config = await loadAppConfig(root);
  const storage = initStorage(
    validateStorageConfig(config["storage"] as StorageConfig | undefined)
  );
  const source = storage.disk(from);
  const target = storage.disk(to);
  const prune = flags.includes("--prune");
  const dryRun = flags.includes("--dry-run");
  const files = await source.listAll();
  const copied: string[] = [];
  for (const file of files) {
    const destination = await target.head(file.key).catch(() => undefined);
    if (
      destination !== undefined &&
      destination.size === file.size &&
      destination.etag === file.etag
    ) {
      continue;
    }
    if (!dryRun) {
      const body = await source.get(file.key);
      await target.put(file.key, await body.blob(), {
        contentType: file.contentType,
      });
    }
    copied.push(file.key);
  }
  if (prune) {
    for (const file of await target.listAll()) {
      if (files.some((entry) => entry.key === file.key)) continue;
      if (!dryRun) await target.delete(file.key);
    }
  }
  process.stdout.write(
    `${dryRun ? "would sync" : "synced"} ${copied.length} object(s) ${from} → ${to}\n`
  );
}

/** `kwiva storage:clear [disk]` — dev-only helper, refuses "s3" without --force. */
export async function storageClearCommand(
  root: string,
  diskName?: string,
  flags: ReadonlyArray<string> = []
): Promise<void> {
  const config = await loadAppConfig(root);
  const storage = initStorage(
    validateStorageConfig(config["storage"] as StorageConfig | undefined)
  );
  const name =
    diskName ??
    validateStorageConfig(config["storage"] as StorageConfig | undefined)
      .default;
  if (
    (name === "s3" || name === "gcs" || name === "azure") &&
    !flags.includes("--force")
  ) {
    throw new KwivaError(
      "BAD_REQUEST",
      `refusing to clear remote disk "${name}" without --force`
    );
  }
  const disk = storage.disk(name);
  const count = await disk.clear();
  process.stdout.write(`cleared ${count} object(s) from ${name}\n`);
}

/** `kwiva search:reindex [model]` — rebuild the model's GIN index. */
export async function searchReindexCommand(
  root: string,
  model?: string
): Promise<void> {
  const config: ConfigDefinition = await loadAppConfig(root);
  if (config["search"] !== undefined) validateSearchConfig(config["search"]);
  if (config["database"] === undefined) {
    throw new KwivaError(
      "BAD_REQUEST",
      "search:reindex needs a database config section"
    );
  }
  configureDatabase(
    config["database"] as Parameters<typeof configureDatabase>[0]
  );
  const db = getDb();
  // Table names come from the bound model IR, never from CLI pluralization.
  const units = await discoverKind(root, "models");
  const tables = new Map<string, string>();
  for (const unit of units) {
    const bound = boundOf(unit.unit as object);
    if (bound?.table !== undefined) tables.set(unit.name, bound.table);
  }
  if (model !== undefined) {
    const table = tables.get(model);
    if (table === undefined) {
      throw new KwivaError(
        "BAD_REQUEST",
        `model "${model}" is not searchable/discoverable in this app`
      );
    }
    await reindexSearch(db, table);
    await probeSearch(db, table);
    process.stdout.write(`reindexed ${model}\n`);
    return;
  }
  let count = 0;
  for (const unit of units) {
    const ir = (unit.unit as { ir?: { options?: { search?: unknown } } }).ir;
    const table = tables.get(unit.name);
    if (ir?.options?.search === undefined || table === undefined) continue;
    await reindexSearch(db, table);
    await probeSearch(db, table);
    count += 1;
  }
  process.stdout.write(`reindexed ${count} searchable model(s)\n`);
}

/** Load custom tools declared under `src/app/mcp/tools/`. */
async function loadCustomTools(root: string): Promise<McpTool[]> {
  const dir = resolve(root, "src/app/mcp/tools");
  const tools: McpTool[] = [];
  const glob = new Bun.Glob("**/*.{ts,tsx}");
  let entries: string[] = [];
  try {
    entries = [...glob.scanSync(dir)];
  } catch {
    return tools;
  }
  for (const entry of entries.sort()) {
    if (entry.endsWith(".test.ts")) continue;
    const mod = (await import(pathToFileURL(join(dir, entry)).href)) as Record<
      string,
      unknown
    >;
    for (const [name, value] of Object.entries(mod)) {
      if (typeof value !== "object" || value === null) continue;
      const candidate = value as {
        name?: unknown;
        input?: unknown;
        handler?: unknown;
      };
      if (
        typeof candidate.name === "string" &&
        candidate.input !== undefined &&
        typeof candidate.handler === "function"
      ) {
        tools.push(registerMcpTool(name, value as McpTool));
      }
    }
  }
  return tools;
}

// `kwiva mcp` — serve configured tools over stdio (auth "none"). */
export async function mcpCommand(root: string): Promise<void> {
  const config = await loadAppConfig(root);
  const validated = validateMcpConfig(config["mcp"] ?? {});
  if (validated.enabled === false) return;
  const original = (config["mcp"] ?? {}) as McpConfig;
  const section: McpConfig = {
    ...original,
    ...validated,
    transport: "stdio",
    auth: "none",
  };
  const resolved = validateMcpConfig(section);
  const tools = [
    ...generateModelTools({ config: resolved }),
    ...(await loadCustomTools(root)),
  ];
  // stdio owns stdout — never write diagnostics there.
  runStdio({
    config: resolved,
    tools,
    onerror: (e) => process.stderr.write(`${text(e)}\n`),
  });
}

/** `kwiva mcp:print-config` — print an agent-side client configuration. */
export async function mcpPrintConfigCommand(root: string): Promise<void> {
  const config = await loadAppConfig(root);
  const validated = validateMcpConfig(config["mcp"] ?? {});
  const route = validated.route;
  process.stdout.write(
    `${JSON.stringify(
      {
        mcpServers: {
          kwiva: {
            url: `http://localhost:3000${route}`,
            ...(validated.auth === "bearer"
              ? { headers: { authorization: "Bearer $KWIVA_MCP_TOKEN" } }
              : {}),
          },
        },
      },
      null,
      2
    )}\n`
  );
}

/** `kwiva doctor` — validate all M11 config sections and report a summary. */
export async function doctorCommand(root: string): Promise<void> {
  const config = await loadAppConfig(root);
  const checks: Array<[string, () => void | Promise<void>]> = [
    [
      "storage",
      async () => {
        const storage = initStorage(
          validateStorageConfig(config["storage"] as StorageConfig | undefined)
        );
        await storage.disk().list({ limit: 1 });
      },
    ],
    [
      "search",
      async () => {
        validateSearchConfig(config["search"] ?? {});
        if (config["database"] === undefined) {
          throw new KwivaError(
            "BAD_REQUEST",
            "search probe needs a database config section"
          );
        }
        configureDatabase(
          config["database"] as Parameters<typeof configureDatabase>[0]
        );
        const capability = await searchCapability(getDb());
        if (!capability.supported) {
          throw new KwivaError(
            "BAD_REQUEST",
            `search needs Postgres >= 12 (found ${capability.version})`
          );
        }
        process.stdout.write(`      postgres ${capability.version}\n`);
      },
    ],
    [
      "mcp",
      async () => {
        const validated = validateMcpConfig(config["mcp"] ?? {});
        await discoverKind(root, "models");
        const tools = [
          ...generateModelTools({ config: validated }),
          ...(await loadCustomTools(root)),
        ];
        process.stdout.write(`      ${tools.length} tool(s)\n`);
      },
    ],
  ];
  const failed: string[] = [];
  for (const [name, check] of checks) {
    try {
      await check();
      process.stdout.write(`ok    ${name}\n`);
    } catch (error) {
      failed.push(name);
      process.stderr.write(`fail  ${name}: ${text(error)}\n`);
    }
  }
  if (failed.length > 0)
    throw new KwivaError("BAD_REQUEST", `doctor: ${failed.join(", ")}`);
}
