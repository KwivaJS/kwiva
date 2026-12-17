// Discovery — scan the default folders under an app root, import every unit
// module, and register it by const name (ADR-0013, ADR-0014).

import {
  bunFileUrl,
  bunJoinPath,
  bunRelativePath,
  bunResolvePath,
  bunWalkFiles,
} from "../bun-native";

export type UnitKind =
  | "models"
  | "services"
  | "policies"
  | "jobs"
  | "events"
  | "listeners"
  | "tasks"
  | "workflows"
  | "commands"
  | "controllers"
  | "middleware"
  | "pages"
  | "panel"
  | "health"
  | "notifications";

export const DEFAULT_FOLDERS: Record<UnitKind, string> = {
  models: "src/app/models",
  services: "src/app/services",
  policies: "src/app/policies",
  jobs: "src/app/jobs",
  events: "src/app/events",
  listeners: "src/app/listeners",
  tasks: "src/app/tasks",
  workflows: "src/app/workflows",
  commands: "src/app/commands",
  controllers: "src/app/http/controllers",
  middleware: "src/app/http/middleware",
  pages: "src/ui/pages",
  panel: "src/app/panel",
  health: "src/app/health",
  notifications: "src/app/notifications",
};

/**
 * Generated page modules (Panel and other codegen) live outside app source so
 * `src/ui/pages` stays hand-written. Scanned in addition to the default pages
 * folder by app assembly; absent means no generated pages.
 */
export const GENERATED_PAGES_FOLDER = "src/.kwiva/pages";

/** Discovery options. `accept` lets an owning package filter tagged units. */
export interface DiscoverOptions {
  readonly accept?: (unit: unknown) => boolean;
  /** Override the folder for this discovery pass (e.g. generated pages). */
  readonly folder?: string;
}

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
  const mod = (await import(bunFileUrl(absPath))) as Record<string, unknown>;
  return mod;
}

/**
 * Bind a discovered model to its exported const name. The model package owns
 * the registry; core only relies on the structural `bindName` seam (the same
 * pattern as controllers' `bindRouteIds`).
 */
function bindModelName(name: string, unit: object): void {
  const bind = (unit as { bindName?: unknown }).bindName;
  if (typeof bind === "function") {
    (bind as (name: string) => void).call(unit, name);
  }
}

/** Discover one unit kind from its default folder (import + register). */
async function discoverFolder(
  root: string,
  kind: UnitKind,
  options?: DiscoverOptions
): Promise<RegisteredUnit[]> {
  return discoverFolderAt(
    root,
    options?.folder ?? DEFAULT_FOLDERS[kind],
    kind,
    options
  );
}

/** Discover units from an explicit folder relative to `root` (flat). */
export async function discoverPaths(
  root: string,
  folders: ReadonlyArray<string>,
  options?: DiscoverOptions
): Promise<RegisteredUnit[]> {
  const units: RegisteredUnit[] = [];
  for (const folder of folders) {
    units.push(...(await discoverFolderAt(root, folder, undefined, options)));
  }
  return units;
}

/**
 * Discover one explicit folder. Internal to the core package (not on the
 * public barrel): the module system calls it with mirrored module folders.
 */
export async function discoverFolderAt(
  root: string,
  folder: string,
  kind?: UnitKind,
  options?: DiscoverOptions
): Promise<RegisteredUnit[]> {
  const abs = bunResolvePath(root, folder);
  // Pages and Panel nest by design; other kinds stay flat (subfolders are
  // helpers, never units).
  const nested = kind === "pages" || kind === "panel";
  const files = nested ? await walkFiles(abs) : await topFiles(abs);
  const units: RegisteredUnit[] = [];
  const seen = new Set<object>();
  for (const file of files) {
    const absPath = bunJoinPath(abs, file);
    const mod = await importModule(file, absPath);
    for (const [name, unit] of Object.entries(mod)) {
      if (
        (typeof unit !== "object" || unit === null) &&
        typeof unit !== "function"
      ) {
        continue;
      }
      if (options?.accept !== undefined && !options.accept(unit)) continue;
      // Folder barrels re-export the same const from unit files. Register the
      // identity once so a barrel cannot double-mount a controller/page or
      // instantiate a service twice.
      if (seen.has(unit as object)) continue;
      seen.add(unit as object);
      if (kind === "models") bindModelName(name, unit);
      const source = bunRelativePath(root, absPath);
      const registered: RegisteredUnit = { name, source, unit };
      if (kind === "pages") {
        registered.route = derivePageRoute(bunRelativePath(abs, absPath));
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
  kind: UnitKind,
  options?: DiscoverOptions
): Promise<RegisteredUnit[]> {
  return discoverFolder(root, kind, options);
}

/** Scan the default folders under `root`, importing and registering every unit. */
export async function discoverUnits(
  root: string,
  options: Partial<Record<UnitKind, DiscoverOptions>> = {}
): Promise<UnitRegistry> {
  const registry = {} as UnitRegistry;
  for (const kind of Object.keys(DEFAULT_FOLDERS) as UnitKind[]) {
    registry[kind] = await discoverFolder(root, kind, options[kind]);
  }
  return registry;
}

/** Top-level source files of a folder (absent folder → []). */
async function topFiles(abs: string): Promise<string[]> {
  let entries: string[];
  try {
    entries = await bunWalkFiles(abs, { pattern: "*" });
  } catch {
    return []; // folder absent — nothing to discover
  }
  return entries.filter(isSourceFile);
}

/** Source files under a folder, recursively (relative POSIX paths). */
async function walkFiles(abs: string): Promise<string[]> {
  let entries: string[];
  try {
    entries = await bunWalkFiles(abs);
  } catch {
    return []; // folder absent — nothing to discover
  }
  return entries.filter(isSourceFile);
}
