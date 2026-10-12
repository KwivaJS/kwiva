// loadConfig — the config-folder loader (ADR-0013).
//
// Discovers `src/config/*.ts`, keys each section by its file name, merges
// built-in defaults, applies env overrides, and returns the merged
// `ConfigDefinition`. Merge precedence: environment > `src/config/<section>.ts`
// > built-in defaults. Env vars follow `SECTION_KEY` upper-snake convention:
// `app.port` → `APP_PORT`, `database.pool.max` → `DATABASE_POOL_MAX`.

import { readdirSync } from "node:fs";
import { join, resolve, relative } from "node:path";
import { pathToFileURL } from "node:url";

import type {
  ConfigDefinition,
  AppConfig,
  LoggerConfig,
} from "./define-config";

/** Built-in defaults for the core-known sections (ADR-0013). */
const BUILT_IN_DEFAULTS: Partial<ConfigDefinition> = {
  app: { port: 3000, host: "localhost" },
  logger: { level: "info", sink: "console" },
};

function isConfigFile(name: string): boolean {
  return (
    name.endsWith(".ts") &&
    !name.endsWith(".d.ts") &&
    !name.endsWith(".test.ts")
  );
}

function camelToUpperSnake(value: string): string {
  return value
    .replace(/[A-Z]/g, (char) => `_${char}`)
    .toUpperCase()
    .replace(/^_/, "");
}

/** The env var that overrides `section.<keyPath>` (e.g. `database.pool.max`). */
export function envVarFor(section: string, keyPath: string): string {
  const parts = [section, ...keyPath.split(".")].map(camelToUpperSnake);
  return parts.join("_");
}

/** Apply env overrides for one section, preserving existing file values. */
function applyEnvOverrides(
  section: Record<string, unknown>,
  sectionName: string,
  env: Record<string, string | undefined>
): void {
  const walk = (obj: Record<string, unknown>, prefix: string): void => {
    for (const [key, value] of Object.entries(obj)) {
      const keyPath = prefix ? `${prefix}.${key}` : key;
      const envVar = envVarFor(sectionName, keyPath);
      const raw = env[envVar];
      if (raw !== undefined && raw !== "") {
        obj[key] = coerce(raw);
      } else if (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value)
      ) {
        walk(value as Record<string, unknown>, keyPath);
      }
    }
  };
  walk(section, "");
}

/** Best-effort coercion for env strings (numbers, booleans, JSON, strings). */
function coerce(raw: string): unknown {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null") return null;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

async function importSection(
  absPath: string
): Promise<Record<string, unknown> | undefined> {
  try {
    const mod = (await import(pathToFileURL(absPath).href)) as {
      default?: unknown;
    };
    return typeof mod.default === "object" && mod.default !== null
      ? (mod.default as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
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
  const abs = resolve(root, dir);
  const merged: Record<string, unknown> = {};

  // Built-in defaults for core-known sections.
  for (const [section, defaults] of Object.entries(BUILT_IN_DEFAULTS)) {
    merged[section] = { ...(defaults as object) };
  }

  let entries: string[] = [];
  try {
    entries = readdirSync(abs);
  } catch {
    // config folder absent — defaults + env overrides still apply
  }

  const files = entries.filter(isConfigFile).sort();
  for (const file of files) {
    const section = file.replace(/\.ts$/, "");
    const sectionValue = await importSection(join(abs, file));
    if (sectionValue === undefined) continue;
    const base = (merged[section] as Record<string, unknown> | undefined) ?? {};
    merged[section] = { ...base, ...sectionValue };
  }

  // Environment wins over file and defaults.
  for (const [section, value] of Object.entries(merged)) {
    if (typeof value === "object" && value !== null) {
      applyEnvOverrides(value as Record<string, unknown>, section, env);
    }
  }

  // Section validators (e.g. auth's `validateAuthConfig` for
  // `src/config/auth.ts`). Each throws on an invalid shape; throws propagate.
  for (const [section, validator] of Object.entries(validators)) {
    if (merged[section] !== undefined) {
      validator(merged[section]);
    }
  }

  validate(merged as ConfigDefinition);
  return merged as ConfigDefinition;
}

function validate(config: ConfigDefinition): void {
  if (config.app !== undefined) {
    const app = config.app as AppConfig;
    if (
      app.port !== undefined &&
      (typeof app.port !== "number" || !Number.isInteger(app.port))
    ) {
      throw new TypeError(
        `config.app.port must be an integer, got ${String(app.port)}`
      );
    }
  }
  if (config.logger !== undefined) {
    const logger = config.logger as LoggerConfig;
    if (
      logger.level !== undefined &&
      !["debug", "info", "warn", "error"].includes(logger.level)
    ) {
      throw new TypeError(
        `config.logger.level must be one of debug|info|warn|error, got ${logger.level}`
      );
    }
  }
}
