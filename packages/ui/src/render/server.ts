// @kwiva/ui/server — node-only page serving (M4, batch 4.6).
//
// `createPagesController` compiles discovered pages into an `@kwiva/http`
// controller (pages ride the same `Controller` surface: middleware, auth,
// `onError` behave exactly like RPC routes); `discoverLayouts` scans
// `src/ui/layouts/`. Imported by boot code (`@kwiva/cli`) — never by
// browser bundles (node:fs + the http engine stay server-side).

import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

import { defineController, type Controller } from "@kwiva/http";

import { renderPage, type RenderOptions } from "./renderer";
import type { DiscoveredPage } from "../pages/pages";
import type { DiscoveredLayout } from "../pages/layout-resolution";

/** Options for `createPagesController` (renderer options pass through). */
export interface PagesControllerOptions extends RenderOptions {}

/**
 * Compile pages into a controller: one GET route per pattern, page
 * middleware first, then `load` → render. The pattern rides into the JSON
 * envelope (`RenderOptions.pattern`) for soft navigation.
 */
export function createPagesController(
  pages: ReadonlyArray<DiscoveredPage>,
  options: PagesControllerOptions = {}
): Controller {
  return defineController({
    routes: (api) => {
      for (const entry of pages) {
        api.get(entry.pattern, {
          middleware: [...entry.page.middleware],
          handler: (ctx) =>
            renderPage(entry.page, ctx, { ...options, pattern: entry.pattern }),
        });
      }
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

function walkLayouts(dir: string, base: string, out: string[]): void {
  let entries: string[];
  try {
    entries = readdirSync(dir).sort();
  } catch {
    return; // folder absent — no layouts
  }
  for (const name of entries) {
    const abs = join(dir, name);
    const rel = relative(base, abs).split("\\").join("/");
    if (statSync(abs).isDirectory()) {
      walkLayouts(abs, base, out);
    } else if (isLayoutFile(name)) {
      out.push(rel);
    }
  }
}

/**
 * Scan `src/ui/layouts` (relative to the app root) and import every layout
 * module. Returns `[]` when the folder is absent.
 */
export async function discoverLayouts(
  root: string = process.cwd()
): Promise<DiscoveredLayout[]> {
  const base = join(root, "src", "ui", "layouts");
  const files: string[] = [];
  walkLayouts(base, base, files);
  const layouts: DiscoveredLayout[] = [];
  for (const file of files) {
    const mod = (await import(pathToFileURL(join(base, file)).href)) as Record<
      string,
      unknown
    >;
    layouts.push({ path: file, module: mod });
  }
  return layouts;
}
