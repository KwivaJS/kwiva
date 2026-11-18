// Discovery — scan the default folders under an app root, import every unit
// module, and register it by const name (ADR-0013, ADR-0014).

import { readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export type UnitKind =
  | "models"
  | "services"
  | "policies"
  | "jobs"
  | "events"
  | "tasks"
  | "commands"
  | "controllers"
  | "middleware"
  | "pages";

export const DEFAULT_FOLDERS: Record<UnitKind, string> = {
  models: "src/app/models",
  services: "src/app/services",
  policies: "src/app/policies",
  jobs: "src/app/jobs",
  events: "src/app/events",
  tasks: "src/app/tasks",
  commands: "src/app/commands",
  controllers: "src/app/http/controllers",
  middleware: "src/app/http/middleware",
  pages: "src/ui/pages",
};

export interface RegisteredUnit<U = unknown> {
  /** Const name (the unit's identity, ADR-0009). */
  name: string;
  /** Source file, relative to the app root. */
  source: string;
  /** The exported unit value. */
  unit: U;
  /** Derived route pattern (pages only, ADR-0014). */
  route?: string;
}

export type UnitRegistry = Record<UnitKind, RegisteredUnit[]>;

function isSourceFile(name: string): boolean {
  return (
    (name.endsWith(".ts") || name.endsWith(".tsx")) &&
    !name.endsWith(".d.ts") &&
    !name.endsWith(".test.ts")
  );
}

/**
 * Derive a page route from its file path relative to `src/ui/pages`
 * (ADR-0014): `index.tsx` names the directory root, `$param` maps to
 * `:param`, a lone `$` maps to a splat. Segments pass through verbatim.
 */
export function derivePageRoute(relativePath: string): string {
  const withoutExt = relativePath.replace(/\.(tsx|ts)$/, "");
  const segments = withoutExt.split(/[\\/]/).filter(Boolean);
  const parts: string[] = [];
  for (const segment of segments) {
    if (segment === "index") continue;
    if (segment === "$") parts.push("*");
    else if (segment.startsWith("$")) parts.push(`:${segment.slice(1)}`);
    else parts.push(segment);
  }
  return `/${parts.join("/")}`;
}

async function importModule(
  source: string,
  absPath: string
): Promise<Record<string, unknown>> {
  const mod = (await import(pathToFileURL(absPath).href)) as Record<
    string,
    unknown
  >;
  return mod;
}

/** Discover one unit kind from its default folder (import + register). */
async function discoverFolder(
  root: string,
  kind: UnitKind
): Promise<RegisteredUnit[]> {
  const abs = resolve(root, DEFAULT_FOLDERS[kind]);
  // Pages nest by design (`posts/index.tsx` — ADR-0014); every other
  // kind stays flat (subfolders are helpers, never units).
  const files = kind === "pages" ? walkFiles(abs) : topFiles(abs);
  const units: RegisteredUnit[] = [];
  for (const file of files) {
    const absPath = join(abs, file);
    const mod = await importModule(file, absPath);
    for (const [name, unit] of Object.entries(mod)) {
      if (typeof unit !== "object" || unit === null) continue;
      const source = relative(root, absPath).split("\\").join("/");
      const registered: RegisteredUnit = { name, source, unit };
      if (kind === "pages") {
        registered.route = derivePageRoute(
          relative(abs, absPath).split("\\").join("/")
        );
      }
      units.push(registered);
    }
  }
  return units;
}

/**
 * Discover a single unit kind — used by the CLI to load app commands without
 * importing the rest of the app tree.
 */
export async function discoverKind(
  root: string,
  kind: UnitKind
): Promise<RegisteredUnit[]> {
  return discoverFolder(root, kind);
}

/** Scan the default folders under `root`, importing and registering every unit. */
export async function discoverUnits(root: string): Promise<UnitRegistry> {
  const registry: UnitRegistry = {
    models: [],
    services: [],
    policies: [],
    jobs: [],
    events: [],
    tasks: [],
    commands: [],
    controllers: [],
    middleware: [],
    pages: [],
  };
  for (const kind of Object.keys(DEFAULT_FOLDERS) as UnitKind[]) {
    registry[kind] = await discoverFolder(root, kind);
  }
  return registry;
}

/** Top-level source files of a folder (absent folder → []). */
function topFiles(abs: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(abs);
  } catch {
    return []; // folder absent — nothing to discover
  }
  return entries.filter(isSourceFile).sort();
}

/** Source files under a folder, recursively (relative POSIX paths). */
function walkFiles(abs: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, prefix: string): void => {
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries.sort()) {
      if (statSync(join(dir, name)).isDirectory()) {
        walk(join(dir, name), `${prefix}${name}/`);
      } else if (isSourceFile(name)) {
        out.push(`${prefix}${name}`);
      }
    }
  };
  walk(abs, "");
  return out;
}
