// `kwiva doctor` — validate the M11 config sections and report a summary.
//
// Split from platform.ts to keep both files within the size budget. Each
// check is independent: failures collect into one report and the command
// throws at the end when any check failed.

import {
  discoverAppKind,
  KwivaError,
  type CommandIO,
  type ConfigDefinition,
} from "@kwivajs/core";
import {
  configureDatabase,
  getDb,
  probeCapabilities,
  searchCapability,
  validateSearchConfig,
} from "@kwivajs/data";
import { generateModelTools, validateMcpConfig } from "@kwivajs/mcp";
import {
  initStorage,
  validateStorageConfig,
  type StorageConfig,
} from "@kwivajs/storage";

import { createOutput } from "../io/output";
import { loadAppConfig } from "../server/config-sections";
import { loadCustomTools } from "./mcp-tools";

function text(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** One reported doctor check. */
export interface DoctorCheck {
  readonly name: string;
  readonly ok: boolean;
  readonly detail?: string;
}

/** Count MCP tools after loading models from the global tree and modules. */
async function mcpToolCount(
  root: string,
  config: ConfigDefinition
): Promise<string> {
  const validated = validateMcpConfig(config["mcp"] ?? {});
  await discoverAppKind(root, "models");
  const tools = [
    ...generateModelTools({ config: validated }),
    ...(await loadCustomTools(root)),
  ];
  return `${tools.length} tool(s)`;
}

/** Discovered model names that declare at least one pgvector field. */
async function vectorModels(root: string): Promise<string[]> {
  const units = await discoverAppKind(root, "models");
  const names: string[] = [];
  for (const unit of units) {
    const ir = (
      unit.unit as { ir?: { fields?: Record<string, { kind?: string }> } }
    ).ir;
    const fields = ir?.fields !== undefined ? Object.values(ir.fields) : [];
    if (fields.some((field) => field.kind === "vector")) names.push(unit.name);
  }
  return names;
}

/** Configure the ambient database and probe for the `vector` extension. */
async function vectorProbe(
  config: ConfigDefinition,
  models: string[]
): Promise<string> {
  if (config["database"] === undefined) {
    throw new KwivaError(
      "BAD_REQUEST",
      "vector probe needs a database config section"
    );
  }
  configureDatabase(
    config["database"] as Parameters<typeof configureDatabase>[0]
  );
  const engine = await probeCapabilities(getDb());
  if (!engine.availableExtensions.has("vector")) {
    const have = [...engine.availableExtensions].sort().join(", ") || "none";
    throw new KwivaError(
      "BAD_REQUEST",
      `vector fields declared by ${models.join(", ")} but the "vector" ` +
        `extension is not available on ${engine.kind} (have: ${have}); ` +
        `install pgvector and use the postgres driver`
    );
  }
  return `vector available (${engine.kind})`;
}

type Check = { name: string; run: () => Promise<string | undefined> };

/** The checks, in report order. */
function doctorChecks(root: string, config: ConfigDefinition): Check[] {
  return [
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
    { name: "mcp", run: () => mcpToolCount(root, config) },
    {
      name: "vector",
      run: async () => {
        const models = await vectorModels(root);
        return models.length === 0
          ? "no vector fields declared"
          : vectorProbe(config, models);
      },
    },
  ];
}

export async function doctorCommand(
  root: string,
  io: CommandIO = createOutput(),
  json = false
): Promise<void> {
  const config = await loadAppConfig(root);
  const results: DoctorCheck[] = [];
  for (const check of doctorChecks(root, config)) {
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
