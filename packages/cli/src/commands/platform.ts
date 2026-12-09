// M11 platform commands — storage, search and MCP operations.
//
// These are thin CLI wrappers: the engine code lives in the owning packages,
// and configuration is loaded through the single `loadAppConfig` seam.

import {
  discoverAppKind,
  discoverModules,
  KwivaError,
  type CommandIO,
  type ConfigDefinition,
} from "@kwiva/core";
import {
  bunFileUrl,
  bunJoinPath,
  bunResolvePath,
} from "@kwiva/core/bun-native";
import {
  boundOf,
  configureDatabase,
  getDb,
  probeSearch,
  reindexSearch,
  searchCapability,
  validateSearchConfig,
} from "@kwiva/data";
import {
  generateModelTools,
  registerMcpTool,
  type McpConfig,
  type McpTool,
  validateMcpConfig,
} from "@kwiva/mcp";
import { runStdio } from "@kwiva/mcp/server";
import {
  getStorage,
  initStorage,
  validateStorageConfig,
  type StorageConfig,
} from "@kwiva/storage";

import { createOutput } from "../io/output";
import { loadAppConfig } from "../server/config-sections";

function text(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** `kwiva storage:sync <from> <to> [--prune] [--dry-run]`. */
export async function storageSyncCommand(
  root: string,
  from: string,
  to: string,
  flags: ReadonlyArray<string> = [],
  io: CommandIO = createOutput()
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
  io.line(
    `${dryRun ? "would sync" : "synced"} ${copied.length} object(s) ${from} → ${to}`
  );
}

/** `kwiva storage:clear [disk]` — dev-only helper, refuses "s3" without --force. */
export async function storageClearCommand(
  root: string,
  diskName?: string,
  flags: ReadonlyArray<string> = [],
  io: CommandIO = createOutput()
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
  io.success(`cleared ${count} object(s) from ${name}`);
}

/** `kwiva search:reindex [model]` — rebuild the model's GIN index. */
export async function searchReindexCommand(
  root: string,
  model?: string,
  io: CommandIO = createOutput()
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
  const units = await discoverAppKind(root, "models");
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
    io.success(`reindexed ${model}`);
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
  io.success(`reindexed ${count} searchable model(s)`);
}

/** Custom-tool folders: the global tree plus each feature module. */
async function mcpToolFolders(root: string): Promise<string[]> {
  const folders = ["src/app/mcp/tools"];
  for (const scope of await discoverModules(root)) {
    folders.push(`src/modules/${scope.name}/mcp/tools`);
  }
  return folders;
}

/** Load custom tools declared under the global and module `mcp/tools/`. */
async function loadCustomTools(root: string): Promise<McpTool[]> {
  const tools: McpTool[] = [];
  const seen = new Map<string, string>();
  const glob = new Bun.Glob("**/*.{ts,tsx}");
  for (const folder of await mcpToolFolders(root)) {
    const dir = bunResolvePath(root, folder);
    let entries: string[] = [];
    try {
      entries = [...glob.scanSync(dir)];
    } catch {
      continue; // folder absent
    }
    for (const entry of entries.sort()) {
      if (entry.endsWith(".test.ts")) continue;
      const source = bunJoinPath(folder, entry);
      const mod = (await import(bunFileUrl(bunJoinPath(dir, entry)))) as Record<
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
          const previous = seen.get(candidate.name);
          if (previous !== undefined) {
            throw new Error(
              `duplicate MCP tool "${candidate.name}" (${previous} vs ${source})`
            );
          }
          seen.set(candidate.name, source);
          tools.push(registerMcpTool(name, value as McpTool));
        }
      }
    }
  }
  return tools;
}

// `kwiva mcp` — serve configured tools over stdio (auth "none"). */
export async function mcpCommand(
  root: string,
  io: CommandIO = createOutput()
): Promise<void> {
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
    onerror: (e) => io.error(text(e)),
  });
}

/** `kwiva mcp:print-config` — print an agent-side client configuration. */
export async function mcpPrintConfigCommand(
  root: string,
  io: CommandIO = createOutput()
): Promise<void> {
  const config = await loadAppConfig(root);
  const validated = validateMcpConfig(config["mcp"] ?? {});
  const route = validated.route;
  io.line(
    JSON.stringify(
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
    )
  );
}

/** `kwiva doctor` — validate all M11 config sections and report a summary. */
export interface DoctorCheck {
  readonly name: string;
  readonly ok: boolean;
  readonly detail?: string;
}

export async function doctorCommand(
  root: string,
  io: CommandIO = createOutput(),
  json = false
): Promise<void> {
  const config = await loadAppConfig(root);
  const checks: Array<{
    name: string;
    run: () => Promise<string | undefined>;
  }> = [
    {
      name: "storage",
      run: async () => {
        const storage = initStorage(
          validateStorageConfig(config["storage"] as StorageConfig | undefined)
        );
        await storage.disk().list({ limit: 1 });
        return undefined;
      },
    },
    {
      name: "search",
      run: async () => {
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
        return `postgres ${capability.version}`;
      },
    },
    {
      name: "mcp",
      run: async () => {
        const validated = validateMcpConfig(config["mcp"] ?? {});
        await discoverAppKind(root, "models");
        const tools = [
          ...generateModelTools({ config: validated }),
          ...(await loadCustomTools(root)),
        ];
        return `${tools.length} tool(s)`;
      },
    },
  ];
  const results: DoctorCheck[] = [];
  for (const check of checks) {
    try {
      const detail = await check.run();
      results.push({
        name: check.name,
        ok: true,
        ...(detail === undefined ? {} : { detail }),
      });
      if (!json)
        io.line(
          `ok    ${check.name}${detail === undefined ? "" : `\n      ${detail}`}`
        );
    } catch (error) {
      results.push({ name: check.name, ok: false, detail: text(error) });
      if (!json) io.error(`fail  ${check.name}: ${text(error)}`);
    }
  }
  const failed = results
    .filter((result) => !result.ok)
    .map((result) => result.name);
  if (json) io.json({ ok: failed.length === 0, checks: results });
  if (failed.length > 0)
    throw new KwivaError("BAD_REQUEST", `doctor: ${failed.join(", ")}`);
}
