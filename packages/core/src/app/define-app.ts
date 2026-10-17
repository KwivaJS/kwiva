// defineApp — application assembly by folder discovery (ADR-0013, ADR-0014).
//
// `defineApp` returns an `AppDefinition` record (not the running server).
// Discovery (`discoverUnits` / `assembleApp`) scans the default folders,
// imports every module, registers units, derives page routes from file paths
// (ADR-0014), and merges the additive arrays.

import { readdirSync, statSync } from "node:fs";
import { join, relative, resolve, extname, basename } from "node:path";
import { pathToFileURL } from "node:url";

import type { RequestContext } from "../context/context";

// ---------------------------------------------------------------------------
// Unit definitions — opaque registration seams owned by the defining packages
// (models/services → data, controllers/middleware → http, pages → ui, …).
// Later milestones add fields to these interfaces additively.
// ---------------------------------------------------------------------------

/** Opaque registration seam for discovered models (the frozen contract for
 *  the compiled shape lives in `model-ir.ts` as `ModelDefinition`). */
export interface ModelUnit {}
export interface ServiceDefinition {}
export interface PolicyDefinition {}
export interface ControllerDefinition {}
export interface MiddlewareDefinition {}
export interface JobDefinition {}
export interface EventDefinition {}
export interface TaskDefinition {}

/** Page definition seam (ADR-0014): an explicit `path` wins over derivation. */
export interface PageDefinition {
  path?: string;
}

export interface MacroDefinition {}

/** Per-request resolver: pairs with a name to populate `ctx.<name>` each request. */
export type Resolver = (context: RequestContext) => unknown;

// ---------------------------------------------------------------------------
// AppDefinition + defineApp
// ---------------------------------------------------------------------------

export interface AppDefinition {
  name: string;
  // Additive registrations — units outside the app tree only (ADR-0013);
  // default folders are discovered, never listed here.
  models?: ModelUnit[];
  controllers?: ControllerDefinition[];
  middleware?: MiddlewareDefinition[];
  services?: ServiceDefinition[];
  policies?: PolicyDefinition[];
  pages?: PageDefinition[];
  jobs?: JobDefinition[];
  events?: EventDefinition[];
  macros?: Record<string, MacroDefinition>;
  state?: Record<string, unknown>;
  decorate?: Record<string, unknown>;
  resolve?: Array<[string, Resolver]>;
}

/** Define an application. Returns the assembly record; see `assembleApp`. */
export function defineApp(options: AppDefinition): AppDefinition {
  return { ...options };
}

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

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
    const folder = DEFAULT_FOLDERS[kind];
    const abs = resolve(root, folder);
    // Pages nest by design (`posts/index.tsx` — ADR-0014); every other
    // kind stays flat (subfolders are helpers, never units).
    const files = kind === "pages" ? walkFiles(abs) : topFiles(abs);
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
        registry[kind].push(registered);
      }
    }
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

/**
 * Assemble the app: run discovery, merge additive arrays (units outside the
 * app tree), dedupe by const identity, and derive page routes. An explicit
 * page `path` wins over the derived route (ADR-0014).
 */
export async function assembleApp(
  app: AppDefinition,
  root: string = process.cwd()
): Promise<UnitRegistry> {
  const discovered = await discoverUnits(root);
  const additiveKey: Record<UnitKind, keyof AppDefinition | undefined> = {
    models: "models",
    services: "services",
    policies: "policies",
    jobs: "jobs",
    events: "events",
    tasks: undefined,
    commands: undefined,
    controllers: "controllers",
    middleware: "middleware",
    pages: "pages",
  };
  for (const kind of Object.keys(discovered) as UnitKind[]) {
    const units = discovered[kind];
    const seen = new Set<string>();
    const merged: RegisteredUnit[] = [];
    for (const unit of units) {
      seen.add(unit.name);
      merged.push(unit);
    }
    const key = additiveKey[kind];
    const additive =
      key === undefined
        ? undefined
        : (app[key] as Array<{ path?: string }> | undefined);
    for (const [index, unit] of (additive ?? []).entries()) {
      const name = `additive:${index}`;
      if (seen.has(name)) continue;
      seen.add(name);
      merged.push({
        name,
        source: "<additive>",
        unit,
        route: kind === "pages" ? unit.path : undefined,
      });
    }
    discovered[kind] = merged;
  }
  return discovered;
}
