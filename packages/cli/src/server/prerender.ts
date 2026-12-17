// Prerender pages and GET routes without a listening server (W7-06, PAR-047).
//
// One in-process boot walks the route manifest, merges each route's rules
// (`compiledRulesFor`), renders the selected GET responses, and writes them
// mirroring the URL path. Static pages render by default; `prerender: true`
// rules opt API routes in; parameterized routes need concrete `only` paths.

import { KwivaError } from "@kwivajs/core";
import { bunJoinPath, bunWriteText } from "@kwivajs/core/bun-native";
import { compiledRulesFor } from "@kwivajs/http";

/** Minimal route shape read from the assembled manifest. */
export interface PrerenderRoute {
  readonly method: string;
  readonly fullPath: string;
  readonly routeId?: string;
}

/** A booted app; the default adapter wraps `bootAppFromRoot` (no listen). */
export interface PrerenderApp {
  readonly manifest: ReadonlyArray<PrerenderRoute>;
  readonly config: unknown;
  handle(request: Request): Promise<Response>;
  shutdown?(): Promise<void>;
}

/** Injectable boot seam (tests pass a fake). */
export type PrerenderBoot = (root: string) => Promise<PrerenderApp>;

/** Options for `prerenderApp`. */
export interface PrerenderOptions {
  /** Output directory (created as needed). */
  readonly outDir: string;
  /** Concrete paths; required to fill parameterized routes, restricts others. */
  readonly only?: ReadonlyArray<string>;
  /** Boot override for tests. */
  readonly boot?: PrerenderBoot;
}

/** One rendered file. */
export interface PrerenderWritten {
  readonly method: string;
  readonly path: string;
  readonly file: string;
  readonly status: number;
}

/** One route or path that was not rendered, with the reason. */
export interface PrerenderSkipped {
  readonly method: string;
  readonly path: string;
  readonly reason: string;
}

/** Written files and skipped routes. */
export interface PrerenderResult {
  readonly written: PrerenderWritten[];
  readonly skipped: PrerenderSkipped[];
}

interface PrerenderTarget {
  readonly route: PrerenderRoute;
  readonly path: string;
}

const LOCAL_ORIGIN = "http://localhost";

const bootFromRoot: PrerenderBoot = async (root) => {
  const { bootAppFromRoot } = await import("@kwivajs/testing/boot");
  const booted = await bootAppFromRoot({ root, name: "prerender" });
  return {
    manifest: booted.manifest,
    config: booted.config,
    handle: (request) => booted.server.handle(request),
    shutdown: () => booted.shutdown(),
  };
};

/** Split a route path into non-empty segments (query stripped). */
export function routeSegments(path: string): string[] {
  return path
    .split("?")[0]!
    .split("/")
    .filter((part) => part.length > 0);
}

/** True when a route pattern contains `:param` or `*` segments. */
export function hasRouteParams(path: string): boolean {
  return routeSegments(path).some(
    (part) => part.startsWith(":") || part.startsWith("*")
  );
}

/** Match a concrete path against a rou3-style route pattern. */
export function matchesRoutePattern(pattern: string, path: string): boolean {
  const expected = routeSegments(pattern);
  const actual = routeSegments(path);
  for (let index = 0; index < expected.length; index += 1) {
    const part = expected[index]!;
    if (part.startsWith("*")) return true;
    const candidate = actual[index];
    if (candidate === undefined) return false;
    if (part.startsWith(":")) continue;
    if (part !== candidate) return false;
  }
  return expected.length === actual.length;
}

function isPage(route: PrerenderRoute): boolean {
  return route.routeId?.startsWith("page") === true;
}

function byRoute(left: PrerenderRoute, right: PrerenderRoute): number {
  return (
    left.fullPath.localeCompare(right.fullPath) ||
    left.method.localeCompare(right.method)
  );
}

/** Paths to render for one route, or the reason none apply. */
function selectRoute(
  route: PrerenderRoute,
  prerender: boolean,
  only: ReadonlyArray<string> | undefined
): { paths: string[]; reason: string } {
  if (hasRouteParams(route.fullPath)) {
    const paths = (only ?? []).filter((path) =>
      matchesRoutePattern(route.fullPath, path)
    );
    return paths.length === 0
      ? { paths: [], reason: "parameterized route (pass --only <path>)" }
      : { paths, reason: "" };
  }
  if (prerender) return { paths: [route.fullPath], reason: "" };
  if (only === undefined) {
    return isPage(route)
      ? { paths: [route.fullPath], reason: "" }
      : { paths: [], reason: "no prerender rule" };
  }
  return only.includes(route.fullPath)
    ? { paths: [route.fullPath], reason: "" }
    : { paths: [], reason: "not selected by --only" };
}

function selectTargets(
  app: PrerenderApp,
  only: ReadonlyArray<string> | undefined
): { targets: PrerenderTarget[]; skipped: PrerenderSkipped[] } {
  const targets: PrerenderTarget[] = [];
  const skipped: PrerenderSkipped[] = [];
  const seen = new Set<string>();
  const routes = app.manifest
    .filter((route) => route.method.toUpperCase() === "GET")
    .sort(byRoute);
  for (const route of routes) {
    const rules = compiledRulesFor(app.config).match("GET", route.fullPath);
    const selected = selectRoute(route, rules.prerender === true, only);
    if (selected.paths.length === 0) {
      skipped.push({
        method: "GET",
        path: route.fullPath,
        reason: selected.reason,
      });
      continue;
    }
    for (const path of selected.paths) {
      const key = `${route.method} ${path}`;
      if (seen.has(key)) continue;
      seen.add(key);
      targets.push({ route, path });
    }
  }
  for (const path of only ?? []) {
    if (!targets.some((target) => target.path === path)) {
      skipped.push({ method: "GET", path, reason: "no matching route" });
    }
  }
  return { targets, skipped };
}

/** Safe relative segments (a manifest or --only path cannot escape outDir). */
function safeSegments(path: string): string[] {
  return routeSegments(path).filter((part) => part !== "." && part !== "..");
}

/** `/` → index.html, `/foo` → foo/index.html, API → foo.json. */
function outputFile(outDir: string, path: string, page: boolean): string {
  const parts = safeSegments(path);
  if (page) return bunJoinPath(outDir, ...parts, "index.html");
  if (parts.length === 0) return bunJoinPath(outDir, "index.json");
  return bunJoinPath(
    outDir,
    ...parts.slice(0, -1),
    `${parts[parts.length - 1]!}.json`
  );
}

interface RenderOutcome {
  readonly written?: PrerenderWritten;
  readonly skipped?: PrerenderSkipped;
}

async function renderTarget(
  app: PrerenderApp,
  outDir: string,
  target: PrerenderTarget
): Promise<RenderOutcome> {
  const response = await app.handle(
    new Request(`${LOCAL_ORIGIN}${target.path}`)
  );
  const body = await response.text();
  if (response.status < 200 || response.status >= 300) {
    return {
      skipped: {
        method: "GET",
        path: target.path,
        reason: `HTTP ${response.status}`,
      },
    };
  }
  const file = outputFile(outDir, target.path, isPage(target.route));
  await bunWriteText(file, body);
  return {
    written: {
      method: "GET",
      path: target.path,
      file,
      status: response.status,
    },
  };
}

/**
 * Boot once, render the selected GET routes in-process, and write files under
 * `outDir`. Returns what was written and why routes were skipped.
 */
export async function prerenderApp(
  root: string,
  options: PrerenderOptions
): Promise<PrerenderResult> {
  const boot = options.boot ?? bootFromRoot;
  const app = await boot(root);
  try {
    const selection = selectTargets(app, options.only);
    const written: PrerenderWritten[] = [];
    const skipped = [...selection.skipped];
    for (const target of selection.targets) {
      const outcome = await renderTarget(app, options.outDir, target);
      if (outcome.written !== undefined) written.push(outcome.written);
      if (outcome.skipped !== undefined) skipped.push(outcome.skipped);
    }
    return { written, skipped };
  } finally {
    await app.shutdown?.();
  }
}

// ---- Route snapshots (shared by the agent CLI's snapshot/diff) ------------

/** One recorded request/response pair (JSONL snapshot line). */
export interface SnapshotEntry {
  readonly method: string;
  readonly path: string;
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly body: string;
}

/** Added/removed/changed entries between two snapshots. */
export interface SnapshotDiff {
  readonly changed: boolean;
  readonly added: ReadonlyArray<SnapshotEntry>;
  readonly removed: ReadonlyArray<SnapshotEntry>;
  readonly changedEntries: ReadonlyArray<{
    readonly method: string;
    readonly path: string;
    readonly before: SnapshotEntry;
    readonly after: SnapshotEntry;
  }>;
}

const entryKey = (entry: SnapshotEntry): string =>
  `${entry.method} ${entry.path}`;

/** Compare two collected snapshots by `method path`. */
export function compareSnapshots(
  before: ReadonlyArray<SnapshotEntry>,
  after: ReadonlyArray<SnapshotEntry>
): SnapshotDiff {
  const beforeByKey = new Map(before.map((entry) => [entryKey(entry), entry]));
  const afterByKey = new Map(after.map((entry) => [entryKey(entry), entry]));
  const added = after.filter((entry) => !beforeByKey.has(entryKey(entry)));
  const removed = before.filter((entry) => !afterByKey.has(entryKey(entry)));
  const changedEntries: Array<{
    method: string;
    path: string;
    before: SnapshotEntry;
    after: SnapshotEntry;
  }> = [];
  for (const [key, next] of afterByKey) {
    const previous = beforeByKey.get(key);
    if (previous === undefined) continue;
    const same =
      previous.status === next.status &&
      previous.body === next.body &&
      JSON.stringify(previous.headers) === JSON.stringify(next.headers);
    if (!same) {
      changedEntries.push({
        method: next.method,
        path: next.path,
        before: previous,
        after: next,
      });
    }
  }
  return {
    changed:
      added.length > 0 || removed.length > 0 || changedEntries.length > 0,
    added,
    removed,
    changedEntries,
  };
}

/** Parse JSONL snapshot text, rejecting malformed lines with their number. */
export function parseSnapshot(jsonl: string): SnapshotEntry[] {
  const entries: SnapshotEntry[] = [];
  const lines = jsonl.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!.trim();
    if (line === "") continue;
    try {
      const parsed = JSON.parse(line) as Partial<SnapshotEntry>;
      if (
        typeof parsed.method !== "string" ||
        typeof parsed.path !== "string" ||
        typeof parsed.status !== "number" ||
        typeof parsed.body !== "string" ||
        typeof parsed.headers !== "object" ||
        parsed.headers === null
      ) {
        throw new Error("missing method, path, status, headers or body");
      }
      entries.push({
        method: parsed.method,
        path: parsed.path,
        status: parsed.status,
        headers: parsed.headers as Record<string, string>,
        body: parsed.body,
      });
    } catch (error) {
      throw new KwivaError(
        "BAD_REQUEST",
        `invalid snapshot line ${String(index + 1)}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }
  return entries;
}
