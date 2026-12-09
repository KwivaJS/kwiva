// Route-tree codegen — manifest → `src/.kwiva/types/route-tree.gen.ts`
// (M4, batch 4.1, ADR-0014 D3).
//
// `collectRoutes` boots route REGISTRATION only (no DB, no listening):
// `assembleApp` discovers units (factories are import-safe), `bindRouteIds`
// binds ids, and the input/output schemas introspect to static types.
// `collectPages` resolves page patterns; `scanLayoutFiles` lists layouts
// for the browser bundle. `emitRouteTree` renders the generated module
// (runtime maps + `RouteTree`/`PageTree` interfaces + the
// `ClientRegister` augmentation that types the singleton).

import { assembleApp, loadAppDefinition } from "@kwiva/core";
import {
  bunJoinPath,
  bunRelativePath,
  bunWriteText,
} from "@kwiva/core/bun-native";
import {
  bindRouteIds,
  type Controller,
  type RouteDefinition,
} from "@kwiva/http";
import { pagesFromRegistry } from "@kwiva/ui";

import { introspect, type IntrospectedType } from "./introspect";

/** One route's collected contract. */
export interface CollectedRoute {
  readonly id: string;
  readonly method: string;
  readonly path: string;
  readonly params: ReadonlyArray<string>;
  readonly input: {
    params?: IntrospectedType;
    query?: IntrospectedType;
    body?: IntrospectedType;
  };
  readonly output: IntrospectedType;
  readonly isWS: boolean;
}

/** One page's collected pattern. */
export interface CollectedPage {
  readonly pattern: string;
  readonly params: ReadonlyArray<string>;
}

/** Template params (`:id` → `id`, `:id?` → `id`, lone `*` → `*`). */
export function templateParams(path: string): string[] {
  const params: string[] = [];
  for (const segment of path.split("/").filter(Boolean)) {
    if (segment === "*") params.push("*");
    else if (segment.startsWith(":"))
      params.push(segment.slice(1).replace(/\?$/, ""));
  }
  return params;
}

function inputEntries(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null) return {};
  const record = input as Record<string, unknown>;
  const entries = record["entries"];
  if (typeof entries !== "object" || entries === null) return {};
  return entries as Record<string, unknown>;
}

/** True for controller objects (contracts/helpers discovered alongside). */
function isControllerLike(unit: unknown): unit is Controller {
  return (
    typeof unit === "object" &&
    unit !== null &&
    Array.isArray((unit as { routes?: unknown }).routes)
  );
}

/** Collect every RPC + WS route (bound ids, introspected schemas). */
export async function collectRoutes(root: string): Promise<CollectedRoute[]> {
  const registry = await assembleApp(
    await loadAppDefinition(root, "codegen"),
    root
  );
  const routes: CollectedRoute[] = [];
  for (const unit of registry.controllers) {
    if (!isControllerLike(unit.unit)) continue;
    const bound = bindRouteIds(unit.name, unit.unit);
    for (const route of bound) {
      routes.push(collectRoute(route));
    }
  }
  routes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return routes;
}

function collectRoute(route: RouteDefinition): CollectedRoute {
  const id = route.routeId ?? `${route.method} ${route.fullPath}`;
  const params = templateParams(route.fullPath);
  const entries = inputEntries(route.input);
  const section = (name: string): IntrospectedType | undefined => {
    const schema = entries[name];
    if (schema === undefined) return undefined;
    return introspect(schema);
  };
  const output =
    route.output === undefined
      ? { ts: "unknown", pure: true }
      : introspect(route.output);
  return {
    id,
    method: route.method,
    path: route.fullPath,
    params,
    input: {
      ...(entries["params"] !== undefined
        ? { params: section("params") as IntrospectedType }
        : {}),
      ...(entries["query"] !== undefined
        ? { query: section("query") as IntrospectedType }
        : {}),
      ...(entries["body"] !== undefined
        ? { body: section("body") as IntrospectedType }
        : {}),
    },
    output: output.pure ? output : { ts: "unknown", pure: false },
    isWS: route.method === "WS",
  };
}

/** Collect page patterns (explicit wins, duplicates throw). */
export async function collectPages(root: string): Promise<CollectedPage[]> {
  const registry = await assembleApp(
    await loadAppDefinition(root, "codegen"),
    root
  );
  const pages = pagesFromRegistry(
    registry.pages.map((unit) => ({
      name: unit.name,
      source: unit.source,
      unit: unit.unit,
      ...(unit.route !== undefined ? { route: unit.route } : {}),
    }))
  );
  const collected = pages.map((page) => ({
    pattern: page.pattern,
    params: templateParams(page.pattern),
  }));
  collected.sort((a, b) => (a.pattern < b.pattern ? -1 : 1));
  return collected;
}

const LAYOUT_EXTENSIONS = [".tsx", ".ts", ".jsx", ".js"];

/** List layout files relative to `src/ui/layouts/` (paths only, no imports). */
export function scanLayoutFiles(root: string): string[] {
  const base = bunJoinPath(root, "src", "ui", "layouts");
  const out: string[] = [];
  const walk = (dir: string): void => {
    let entries: string[];
    let files: Set<string>;
    try {
      entries = [
        ...new Bun.Glob("*").scanSync({ cwd: dir, onlyFiles: false }),
      ].sort();
      files = new Set(
        new Bun.Glob("*").scanSync({ cwd: dir, onlyFiles: true })
      );
    } catch {
      return;
    }
    for (const name of entries) {
      if (name.endsWith(".d.ts") || name.endsWith(".test.ts")) continue;
      const abs = bunJoinPath(dir, name);
      if (!files.has(name)) {
        walk(abs);
      } else if (LAYOUT_EXTENSIONS.some((ext) => name.endsWith(ext))) {
        out.push(bunRelativePath(base, abs));
      }
    }
  };
  walk(base);
  return out;
}

// ---------------------------------------------------------------------------
// Emission
// ---------------------------------------------------------------------------

function paramsType(params: ReadonlyArray<string>): string {
  if (params.length === 0) return "{}";
  return `{ ${params
    .map((param) => `readonly ${JSON.stringify(param)}: string;`)
    .join(" ")} }`;
}

function emitRouteInput(route: CollectedRoute): string {
  const fields: string[] = [];
  const template = paramsType(route.params);
  if (route.input.params !== undefined) {
    fields.push(`readonly params: ${template} & ${route.input.params.ts};`);
  } else if (route.params.length > 0) {
    fields.push(`readonly params: ${template};`);
  }
  if (route.input.query !== undefined) {
    fields.push(`readonly query?: ${route.input.query.ts};`);
  }
  if (route.input.body !== undefined) {
    fields.push(`readonly body?: ${route.input.body.ts};`);
  }
  if (fields.length === 0) return "{}";
  return `{\n      ${fields.join("\n      ")}\n    }`;
}

function emitRouteRecord(route: CollectedRoute): string {
  const input = route.isWS ? "unknown" : emitRouteInput(route);
  const output = route.isWS
    ? "unknown"
    : route.output.pure
      ? route.output.ts
      : "unknown";
  return `  ${JSON.stringify(route.id)}: {
    readonly method: ${JSON.stringify(route.method)};
    readonly path: ${JSON.stringify(route.path)};
    input: ${input};
    output: ${output};
  };`;
}

function emitPageRecord(page: CollectedPage): string {
  return `  ${JSON.stringify(page.pattern)}: { readonly params: ${paramsType(page.params)}; };`;
}

/** Render `route-tree.gen.ts` (deterministic: sorted ids/patterns). */
export function emitRouteTree(
  routes: ReadonlyArray<CollectedRoute>,
  pages: ReadonlyArray<CollectedPage>,
  layouts: ReadonlyArray<string>
): string {
  const sortedPages = [...pages].sort((a, b) =>
    a.pattern < b.pattern ? -1 : 1
  );
  const routePaths: Record<string, { method: string; path: string }> = {};
  for (const route of routes) {
    routePaths[route.id] = { method: route.method, path: route.path };
  }
  const lines = [
    "// route-tree.gen.ts — generated by `kwiva dev` / `kwiva build`.",
    "// Do not edit: regenerate when routes or pages change.",
    "",
    "export interface RouteTree {",
    ...routes.map(emitRouteRecord),
    "}",
    "",
    "export interface PageTree {",
    ...sortedPages.map(emitPageRecord),
    "}",
    "",
    `export const routePaths: Record<string, { method: string; path: string }> = ${JSON.stringify(routePaths, null, 2)};`,
    "",
    `export const pagePatterns: string[] = ${JSON.stringify(sortedPages.map((page) => page.pattern))};`,
    "",
    `export const layoutFiles: string[] = ${JSON.stringify([...layouts].sort())};`,
    "",
    'declare module "@kwiva/client" {',
    "  interface ClientRegister {",
    "    routes: RouteTree;",
    "  }",
    "}",
    "",
  ];
  return lines.join("\n");
}

/** Write the route tree to `src/.kwiva/types/route-tree.gen.ts`. */
export async function writeRouteTree(
  root: string
): Promise<{ routes: number; pages: number; file: string }> {
  const routes = await collectRoutes(root);
  const pages = await collectPages(root);
  const layouts = scanLayoutFiles(root);
  const outDir = bunJoinPath(root, "src", ".kwiva", "types");
  const file = bunJoinPath(outDir, "route-tree.gen.ts");
  await bunWriteText(file, emitRouteTree(routes, pages, layouts));
  return { routes: routes.length, pages: pages.length, file };
}
