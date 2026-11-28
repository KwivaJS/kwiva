// Environment overrides — map `section.keyPath` to an upper-snake env var and
// apply it over the file/default value (ADR-0013).

import { isRecord } from "../guards";

function camelToUpperSnake(value: string): string {
  return value
    .replace(/[A-Z]/g, (char) => `_${char}`)
    .toUpperCase()
    .replace(/^_/, "");
}

/** Named environment variables; config stores names, never secret values. */
export type EnvRefs = Readonly<Record<string, string>>;

const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;

/** Validate an `env` section. Throws `TypeError` on a literal or bad name. */
export function checkEnvRefs(value: unknown, path: string): void {
  if (value === undefined) return;
  if (!isRecord(value)) {
    throw new TypeError(`${path} must be an object of env var names`);
  }
  for (const [key, envName] of Object.entries(value)) {
    if (typeof envName !== "string" || !ENV_NAME.test(envName)) {
      throw new TypeError(
        `${path}.${key} must be an UPPER_SNAKE env var name, got ${String(envName)}`
      );
    }
  }
}

/** Read a named variable from the supplied environment. */
export function readEnvRef(
  refs: EnvRefs,
  key: string,
  env: Record<string, string | undefined> = process.env
): string | undefined {
  const name = refs[key];
  return name === undefined ? undefined : env[name];
}

/** The env var that overrides `section.<keyPath>` (e.g. `database.pool.max`). */
export function envVarFor(section: string, keyPath: string): string {
  const parts = [section, ...keyPath.split(".")].map(camelToUpperSnake);
  return parts.join("_");
}

/** Best-effort coercion for env strings (numbers, booleans, JSON, strings). */
export function coerce(raw: string): unknown {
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

/** Apply env overrides for one section, preserving existing file values. */
export function applyEnvOverrides(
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
      } else if (isRecord(value)) {
        walk(value, keyPath);
      }
    }
  };
  walk(section, "");
}
