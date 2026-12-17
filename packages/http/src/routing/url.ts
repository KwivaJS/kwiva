// Named-route URL generation — reverse a route manifest entry by id/name into
// a path (`:param` segments filled from `params`; leftovers become the query
// string). Framework-side only: no engine, no request needed.

import { KwivaError } from "@kwivajs/core";
import type { ManifestEntry } from "../manifest";

export type RouteParams = Record<
  string,
  string | number | boolean | undefined | null
>;

export interface RouteUrlOptions {
  /** Origin to prepend ("https://example.com" → absolute URL). */
  origin?: string;
  /** Query keys to omit (in addition to the path-consumed ones). */
  drop?: string[];
}

/** Resolve a manifest entry by route id or explicit name. */
export function findRoute(
  entries: ManifestEntry[],
  name: string
): ManifestEntry {
  const found = entries.find(
    (entry) => entry.routeId === name || entry.name === name
  );
  if (found === undefined)
    throw new KwivaError("INTERNAL", `unknown route "${name}"`);
  return found;
}

function fillPath(
  path: string,
  params: RouteParams
): { path: string; used: Set<string> } {
  const used = new Set<string>();
  const filled = path
    .split("/")
    .map((segment) => {
      if (!segment.startsWith(":")) return segment;
      const key = segment.slice(1);
      const value = params[key];
      if (value === undefined || value === null)
        throw new KwivaError(
          "INTERNAL",
          `route "${path}" requires param "${key}"`
        );
      used.add(key);
      return encodeURIComponent(String(value));
    })
    .join("/");
  return { path: filled, used };
}

function queryOf(
  params: RouteParams,
  used: Set<string>,
  drop: string[]
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (used.has(key) || drop.includes(key)) continue;
    if (value === undefined || value === null) continue;
    search.set(key, String(value));
  }
  const encoded = search.toString();
  return encoded === "" ? "" : `?${encoded}`;
}

/** Build a URL for a named route from manifest entries. */
export function routeUrl(
  entries: ManifestEntry[],
  name: string,
  params: RouteParams = {},
  options: RouteUrlOptions = {}
): string {
  const route = findRoute(entries, name);
  const { path, used } = fillPath(route.fullPath, params);
  const url = `${path}${queryOf(params, used, options.drop ?? [])}`;
  if (options.origin === undefined) return url;
  return `${options.origin.replace(/\/+$/, "")}${url}`;
}
