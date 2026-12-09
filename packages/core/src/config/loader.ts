// loadConfig — the config-folder loader (ADR-0013).
//
// Discovers `src/config/*.ts`, keys each section by its file name, merges
// built-in defaults, applies env overrides, and returns the merged
// `ConfigDefinition`. Merge precedence: environment > `src/config/<section>.ts`
// > built-in defaults. Env vars follow `SECTION_KEY` upper-snake convention:
// `app.port` → `APP_PORT`, `database.pool.max` → `DATABASE_POOL_MAX`.

import {
  bunFileUrl,
  bunJoinPath,
  bunResolvePath,
  bunWalkFiles,
} from "../bun-native";

import type { ConfigDefinition } from "./define-config";
import { applyEnvOverrides } from "./env";
import { runValidators, validate } from "./validate";

/** Built-in defaults for the core-known sections (ADR-0013). */
const BUILT_IN_DEFAULTS: Partial<ConfigDefinition> = {
  app: { port: 3000, host: "localhost" },
  logger: { level: "info", sink: "console" },
  cache: { driver: "memory", prefix: "kwiva", defaultTtl: 60_000, tags: true },
  kv: { driver: "memory", namespace: "app", defaultTtl: 300_000 },
};

function isConfigFile(name: string): boolean {
  return (
    name.endsWith(".ts") &&
    !name.endsWith(".d.ts") &&
    !name.endsWith(".test.ts")
  );
}

async function importSection(
  absPath: string
): Promise<Record<string, unknown> | undefined> {
  try {
    const mod = (await import(bunFileUrl(absPath))) as { default?: unknown };
    return typeof mod.default === "object" && mod.default !== null
      ? (mod.default as Record<string, unknown>)
      : undefined;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new TypeError(
      `config section "${absPath}" failed to load: ${message}`,
      { cause: error }
    );
  }
}

/** Merge one file section over the existing (default) base for that section. */
function mergeSection(
  merged: Record<string, unknown>,
  section: string,
  sectionValue: Record<string, unknown>
): void {
  const base = (merged[section] as Record<string, unknown> | undefined) ?? {};
  merged[section] = { ...base, ...sectionValue };
}

/**
 * Discover `src/config/*.ts` under `root`, key each section by file name,
 * merge defaults, apply env overrides, and validate.
 */
export async function loadConfig(
  dir = "src/config",
  root: string = process.cwd(),
  env: Record<string, string | undefined> = process.env as Record<
    string,
    string | undefined
  >,
  validators: Record<string, (section: unknown) => void> = {}
): Promise<ConfigDefinition> {
  const abs = bunResolvePath(root, dir);
  const merged: Record<string, unknown> = {};

  // Built-in defaults for core-known sections.
  for (const [section, defaults] of Object.entries(BUILT_IN_DEFAULTS)) {
    merged[section] = { ...(defaults as object) };
  }

  let files: string[] = [];
  try {
    files = (await bunWalkFiles(abs, { pattern: "*" })).filter(isConfigFile);
  } catch {
    // config folder absent — defaults + env overrides still apply
  }

  for (const file of files) {
    const section = file.replace(/\.ts$/, "");
    const sectionValue = await importSection(bunJoinPath(abs, file));
    if (sectionValue === undefined) continue;
    mergeSection(merged, section, sectionValue);
  }

  // Environment wins over file and defaults.
  for (const [section, value] of Object.entries(merged)) {
    if (typeof value === "object" && value !== null) {
      applyEnvOverrides(value as Record<string, unknown>, section, env);
    }
  }

  // Section validators (e.g. auth's `validateAuthConfig` for
  // `src/config/auth.ts`). Each throws on an invalid shape; throws propagate.
  runValidators(merged, validators);

  validate(merged as ConfigDefinition);
  return merged as ConfigDefinition;
}
