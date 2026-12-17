// Catalog loading.
//
// `loadCatalogs(root)` scans `<root>/src/lang/<locale>/<namespace>.ts`,
// imports each file with Bun's TS loader, flattens it to dot keys, and merges
// namespaces per locale. A missing catalog folder is not an error: it yields
// empty catalogs, so an app can start before its first translation lands.

import { canonicalLocaleTag } from "../config";
import {
  flattenCatalog,
  type Catalog,
  type CatalogNode,
  type Catalogs,
} from "./catalog";
import { joinPath, pathToFileUrl } from "./paths";

/** Default catalog directory, relative to the app root. */
export const DEFAULT_CATALOGS_DIR = "src/lang";

/** Options for `loadCatalogs`. */
export interface LoadCatalogsOptions {
  /** Catalog directory relative to `root` (default `src/lang`). */
  catalogs?: string;
  /** Only load these locales. */
  locales?: readonly string[];
  /** File pattern inside each locale folder (default: every `.ts` file). */
  pattern?: string;
}

/**
 * Load every catalog under `root`.
 *
 * Files are merged in sorted path order, so a key repeated in a later
 * namespace file wins deterministically.
 */
export async function loadCatalogs(
  root: string,
  options: LoadCatalogsOptions = {}
): Promise<Catalogs> {
  const directory = options.catalogs ?? DEFAULT_CATALOGS_DIR;
  const base = joinPath(root, directory);
  const files = await catalogFiles(base, options.pattern ?? "**/*.ts");
  const only =
    options.locales === undefined
      ? undefined
      : new Set(options.locales.map(canonicalLocaleTag));
  const catalogs: Catalogs = {};
  for (const file of files) {
    const [rawLocale, ...rest] = file.split("/");
    if (rawLocale === undefined || rawLocale === "" || rest.length === 0) {
      continue;
    }
    const locale = canonicalLocaleTag(rawLocale);
    if (only !== undefined && !only.has(locale)) continue;
    if (isIgnored(rest.join("/"))) continue;
    const catalog = await importCatalog(joinPath(base, file));
    const target = catalogs[locale] ?? (catalogs[locale] = {});
    Object.assign(target, catalog);
  }
  return catalogs;
}

async function catalogFiles(base: string, pattern: string): Promise<string[]> {
  const glob = new Bun.Glob(pattern);
  const files: string[] = [];
  try {
    for await (const entry of glob.scan({ cwd: base, onlyFiles: true })) {
      files.push(entry.replace(/\\/g, "/"));
    }
  } catch {
    return []; // missing catalog folder
  }
  return files.sort();
}

function isIgnored(relative: string): boolean {
  const name = relative.split("/").at(-1) ?? relative;
  return (
    name.startsWith("_") || name.endsWith(".d.ts") || name.endsWith(".test.ts")
  );
}

async function importCatalog(path: string): Promise<Catalog> {
  const module = (await import(pathToFileUrl(path))) as { default?: unknown };
  if (module.default === undefined) {
    throw new TypeError(`catalog "${path}" must default-export an object`);
  }
  const node = module.default;
  if (typeof node !== "object" || node === null || Array.isArray(node)) {
    throw new TypeError(`catalog "${path}" must default-export an object`);
  }
  return flattenCatalog(node as CatalogNode);
}
