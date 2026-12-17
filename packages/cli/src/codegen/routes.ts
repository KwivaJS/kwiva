// V1 route-tree codegen — descriptors + lazy module maps (V4: typed links).
//
// `emitRoutes` is pure: descriptors are sorted by id so output is stable,
// while static/dynamic precedence is decided by `buildTree` at runtime.
// `writeRoutes` collects page sources through the app registry (additive
// pages carry `<additive>` and therefore no importable module). The generated
// module also augments `@kwivajs/ui`'s `RegisteredPages` so `Link`'s `to`
// targets and params are typed from the same page set.

import { assembleApp, loadAppDefinition } from "@kwivajs/core";
import { bunJoinPath, bunWriteText } from "@kwivajs/core/bun-native";
import {
  layoutPatternSegments,
  layoutSegments,
  pagesFromRegistry,
} from "@kwivajs/ui";

import { scanLayoutFiles, templateParams } from "./route-tree";

/** One page fed into route-tree emission. */
export interface RoutePage {
  /** Effective route pattern (`/posts/:id`). */
  readonly pattern: string;
  /** App-relative source file, or `<additive>` for a code-defined page. */
  readonly source: string;
}

/** One generated descriptor (the shape `buildTree` accepts). */
interface Descriptor {
  readonly id: string;
  readonly kind: "layout" | "page" | "notFound";
  readonly path: string;
  readonly mode: "exact" | "prefix";
  readonly source: string;
}

interface ModuleEntry {
  readonly id: string;
  readonly importPath: string;
}

const PAGES_DIR = "src/ui/pages/";
const LAYOUTS_DIR = "src/ui/layouts/";
const ADDITIVE = "<additive>";
const EXTENSION = /\.(tsx|ts|jsx|js|mjs|cjs)$/;

function posix(path: string): string {
  return path.split("\\").join("/");
}

function withoutExtension(path: string): string {
  return posix(path).replace(EXTENSION, "");
}

function compareId(
  a: { readonly id: string },
  b: { readonly id: string }
): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Page id = source path without extension (additive pages use their pattern). */
function pageId(page: RoutePage): string {
  if (page.source === ADDITIVE) {
    return `additive:${page.pattern.replace(/^\//, "")}`;
  }
  const source = posix(page.source);
  const relative = source.startsWith(PAGES_DIR)
    ? source.slice(PAGES_DIR.length)
    : source;
  return withoutExtension(relative);
}

/** Layout ids are namespaced so a same-named page cannot share their id. */
function layoutId(relative: string): string {
  return `layout:${withoutExtension(relative)}`;
}

/** Root layout (`root.ts`) is `/`; mirrors become `/admin`, `/admin/users`. */
function layoutPath(relative: string): string {
  const segments = layoutSegments(posix(relative));
  return segments.length === 0
    ? "/"
    : `/${layoutPatternSegments(segments).join("/")}`;
}

function emitDescriptor(descriptor: Descriptor): string {
  return [
    "  {",
    `    id: ${JSON.stringify(descriptor.id)},`,
    `    kind: ${JSON.stringify(descriptor.kind)},`,
    `    path: ${JSON.stringify(descriptor.path)},`,
    `    mode: ${JSON.stringify(descriptor.mode)},`,
    `    source: ${JSON.stringify(descriptor.source)},`,
    "  },",
  ].join("\n");
}

function buildDescriptors(
  pages: ReadonlyArray<RoutePage>,
  layouts: ReadonlyArray<string>
): Descriptor[] {
  const descriptors: Descriptor[] = [
    {
      id: "notFound",
      kind: "notFound",
      path: "/404",
      mode: "exact",
      source: "generated",
    },
  ];
  for (const layout of [...layouts].sort()) {
    const relative = posix(layout);
    descriptors.push({
      id: layoutId(relative),
      kind: "layout",
      path: layoutPath(relative),
      mode: "prefix",
      source: `${LAYOUTS_DIR}${relative}`,
    });
  }
  for (const page of pages) {
    descriptors.push({
      id: pageId(page),
      kind: "page",
      path: page.pattern,
      mode: "exact",
      source: page.source,
    });
  }
  descriptors.sort(compareId);
  return descriptors;
}

function emitModuleMap(
  name: string,
  entries: ReadonlyArray<ModuleEntry>
): string {
  const lines = [
    `export const ${name}: Record<string, () => Promise<unknown>> = {`,
  ];
  for (const entry of [...entries].sort(compareId)) {
    lines.push(
      `  ${JSON.stringify(entry.id)}: () => import(${JSON.stringify(entry.importPath)}),`
    );
  }
  lines.push("};", "");
  return lines.join("\n");
}

/** Params type for `RegisteredPages` (unquoted identifiers where legal). */
function registeredParamsType(
  params: ReadonlyArray<string>,
  optional: ReadonlySet<string> = new Set()
): string {
  if (params.length === 0) return "{}";
  const entries = params.map((param) => {
    const marker = optional.has(param) ? "?" : "";
    return /^[A-Za-z_$][\w$]*$/.test(param)
      ? `readonly ${param}${marker}: string`
      : `readonly ${JSON.stringify(param)}${marker}: string`;
  });
  return `{ ${entries.join("; ")} }`;
}

/** Optional param names declared by `:name?` segments in a pattern. */
function optionalParams(pattern: string): Set<string> {
  const names = new Set<string>();
  for (const segment of pattern.split("/")) {
    if (segment.startsWith(":") && segment.endsWith("?")) {
      names.add(segment.slice(1, -1));
    }
  }
  return names;
}

/** One `RegisteredPages` entry (V3 typed `Link` register). */
function emitRegisteredPage(page: RoutePage): string {
  const params = registeredParamsType(
    templateParams(page.pattern),
    optionalParams(page.pattern)
  );
  return `    ${JSON.stringify(page.pattern)}: { params: ${params} };`;
}

/**
 * Render `routes.gen.ts`: sorted descriptors, a ranked tree, lazy
 * page/layout module maps keyed by route id, and the V3 `RegisteredPages`
 * augmentation. Deterministic regardless of input order.
 */
export function emitRoutes(
  pages: ReadonlyArray<RoutePage>,
  layouts: ReadonlyArray<string>
): string {
  const descriptors = buildDescriptors(pages, layouts);
  const pageEntries: ModuleEntry[] = pages
    .filter((page) => page.source !== ADDITIVE)
    .map((page) => {
      const id = pageId(page);
      // The entry lives in `src/.kwiva/`, so every source resolves as
      // `../<app-relative path without src/>` (global pages and modules alike).
      const importPath = `../${withoutExtension(page.source).replace(/^src\//, "")}`;
      return { id, importPath };
    });
  const layoutEntries: ModuleEntry[] = layouts.map((layout) => {
    const relative = withoutExtension(layout);
    return {
      id: layoutId(relative),
      importPath: `../ui/layouts/${relative}`,
    };
  });
  return [
    "// routes.gen.ts — generated by `kwiva dev` / `kwiva build`. Do not edit.",
    "",
    'import { buildTree } from "@kwivajs/ui";',
    "",
    'declare module "@kwivajs/ui" {',
    "  interface RegisteredPages {",
    ...[...pages]
      .sort((a, b) =>
        a.pattern < b.pattern ? -1 : a.pattern > b.pattern ? 1 : 0
      )
      .map(emitRegisteredPage),
    "  }",
    "}",
    "",
    "/** Generated descriptors, sorted by id; ranking happens at runtime. */",
    "export const routeDescriptors = [",
    ...descriptors.map(emitDescriptor),
    "] as const;",
    "",
    "export const routeTree = buildTree(routeDescriptors);",
    "",
    emitModuleMap("pageModules", pageEntries),
    emitModuleMap("layoutModules", layoutEntries),
  ].join("\n");
}

/** Collect page pattern + app-relative source (additive pages included). */
export async function collectRoutePages(root: string): Promise<RoutePage[]> {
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
  return pages.map((page) => ({
    pattern: page.pattern,
    source: page.source,
  }));
}

/**
 * Entry-facing page list (informational comments in `entry.client.tsx`).
 * Derived from the same collection as the manifest, so it cannot drift.
 */
export function entryPagesOf(
  pages: ReadonlyArray<RoutePage>
): Array<{ pattern: string; importPath: string }> {
  return pages
    .filter((page) => page.source !== ADDITIVE)
    .map((page) => ({
      pattern: page.pattern,
      importPath: `../${withoutExtension(page.source).replace(/^src\//, "")}`,
    }))
    .sort((a, b) => (a.pattern < b.pattern ? -1 : 1));
}

/** Write `src/.kwiva/routes.gen.ts` (collects pages when not provided). */
export async function writeRoutes(
  root: string,
  collected?: ReadonlyArray<RoutePage>
): Promise<{ file: string; pages: number; layouts: number }> {
  const pages = collected ?? (await collectRoutePages(root));
  const layouts = scanLayoutFiles(root);
  const file = bunJoinPath(root, "src", ".kwiva", "routes.gen.ts");
  await bunWriteText(file, emitRoutes(pages, layouts));
  return { file, pages: pages.length, layouts: layouts.length };
}
