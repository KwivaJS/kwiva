// @kwivajs/ui/server — Bun-native server-only page serving (M4, batch 4.6).
//
// `createPagesController` compiles discovered pages into ONE `@kwivajs/http`
// fallback route: Elysia keeps serving controllers, WS and static assets,
// while page precedence is decided by the owned ranked matcher. Pages still
// ride the same `Controller` surface for middleware and errors.
// `discoverLayouts` scans `src/ui/layouts/`. Imported by boot code
// (`@kwivajs/cli`) — never by browser bundles.

import {
  bunFileUrl,
  bunJoinPath,
  bunResolvePath,
  bunWalkFiles,
} from "@kwivajs/core/bun-native";
import {
  defineController,
  type Controller,
  type HttpContext,
} from "@kwivajs/http";

import { renderRoute } from "./route";
import type { RenderOptions } from "./renderer";
import { pageTree } from "../pages/tree";
import type { DiscoveredPage } from "../pages/pages";
import type { DiscoveredLayout } from "../pages/layout-resolution";

/** Options for `createPagesController` (renderer options pass through). */
export interface PagesControllerOptions extends RenderOptions {}

/**
 * Compile pages into ONE fallback controller. Elysia registers controllers,
 * WS and dev assets first; this catch-all owns page matching, middleware and
 * rendering. The matched pattern rides into the JSON envelope for soft nav.
 */
export function createPagesController(
  pages: ReadonlyArray<DiscoveredPage>,
  options: PagesControllerOptions = {}
): Controller {
  const tree = pageTree(pages, options.layouts ?? []);
  return defineController({
    routes: (api) => {
      // Elysia 2's router ranks param routes above wildcards, so a generated
      // static page (`/posts`) would be stolen by an app route like `/:id`.
      // Register every generated page pattern as a dispatch hint to the SAME
      // owned handler; matching, params and precedence stay in `matchRoute`.
      const handler = (ctx: HttpContext): Promise<Response> =>
        renderRoute(ctx, { ...options, tree, pages });
      pages.forEach((entry, index) => {
        api.get(entry.pattern, { name: `page${String(index)}`, handler });
      });
      api.get("/*", { name: "pageNotFound", handler });
    },
  });
}

// ---------------------------------------------------------------------------
// Layout discovery
// ---------------------------------------------------------------------------

const LAYOUT_EXTENSIONS = new Set([".tsx", ".ts", ".jsx", ".js"]);

function isLayoutFile(name: string): boolean {
  if (name.endsWith(".d.ts") || name.endsWith(".test.ts")) return false;
  const dot = name.lastIndexOf(".");
  if (dot === -1) return false;
  const ext = name.slice(dot);
  return (
    (ext === ".tsx" || ext === ".ts" || ext === ".jsx" || ext === ".js") &&
    LAYOUT_EXTENSIONS.has(ext)
  );
}

async function layoutFiles(base: string): Promise<string[]> {
  try {
    return (await bunWalkFiles(base)).filter((file) =>
      isLayoutFile(file.slice(file.lastIndexOf("/") + 1))
    );
  } catch {
    return []; // folder absent — no layouts
  }
}

/**
 * Scan `src/ui/layouts` (relative to the app root) and import every layout
 * module. Returns `[]` when the folder is absent.
 */
export async function discoverLayouts(
  root: string = process.cwd()
): Promise<DiscoveredLayout[]> {
  const base = bunResolvePath(root, "src", "ui", "layouts");
  const files = await layoutFiles(base);
  const layouts: DiscoveredLayout[] = [];
  for (const file of files) {
    const mod = (await import(bunFileUrl(bunJoinPath(base, file)))) as Record<
      string,
      unknown
    >;
    layouts.push({ path: file, module: mod });
  }
  return layouts;
}
