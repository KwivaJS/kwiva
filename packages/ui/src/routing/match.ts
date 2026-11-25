// Ranked route matcher — one implementation used by server and client.
//
// Static segments outrank dynamic segments, which outrank splats. Pages are
// emitted in rank order, so first-match is correct. Layouts use prefix mode
// and compose root → deepest.

import type {
  CompiledSegment,
  RouteMatch,
  RouteMatchResult,
  RouteNode,
  RouteTree,
} from "./types";

/** Specificity values (higher wins). Optional is reserved for future syntax. */
const RANK = { static: 3, dynamic: 2, splat: 0 } as const;

/** Split and decode a pathname; `null` means malformed percent-encoding. */
function decodeSegments(pathname: string): string[] | null {
  const out: string[] = [];
  for (const raw of pathname.split("/").filter(Boolean)) {
    try {
      out.push(decodeURIComponent(raw));
    } catch {
      return null;
    }
  }
  return out;
}

/** Compile a pattern into segments plus its rank vector. */
export function compileRoute(pattern: string): {
  readonly segments: readonly CompiledSegment[];
  readonly rank: readonly number[];
  readonly params: readonly string[];
} {
  const segments: CompiledSegment[] = [];
  const params: string[] = [];
  for (const raw of pattern.split("/").filter(Boolean)) {
    if (raw === "*") {
      segments.push({ kind: "splat", value: "*" });
      params.push("*");
    } else if (raw.startsWith(":")) {
      const name = raw.slice(1);
      segments.push({ kind: "dynamic", value: name });
      params.push(name);
    } else {
      segments.push({ kind: "static", value: raw });
    }
  }
  return {
    segments,
    rank: segments.map((segment) => RANK[segment.kind]),
    params,
  };
}

/** Compare two rank vectors segment-by-segment, then by length. */
export function compareRank(
  a: readonly number[],
  b: readonly number[]
): number {
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    const left = a[index] ?? 0;
    const right = b[index] ?? 0;
    if (left !== right) return right - left;
  }
  return b.length - a.length;
}

/**
 * Match compiled segments against a decoded pathname. `prefix` allows the
 * path to continue past the pattern (layouts); `exact` requires equal length.
 */
export function matchSegments(
  segments: readonly CompiledSegment[],
  pathSegments: readonly string[],
  mode: "exact" | "prefix"
): Record<string, string> | null {
  const params: Record<string, string> = {};
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (segment === undefined) return null;
    if (segment.kind === "splat") {
      params["*"] = pathSegments.slice(index).join("/");
      return params;
    }
    const actual = pathSegments[index];
    if (actual === undefined) return null;
    if (segment.kind === "dynamic") params[segment.value] = actual;
    else if (segment.value !== actual) return null;
  }
  if (mode === "exact" && pathSegments.length !== segments.length) return null;
  if (mode === "prefix" && pathSegments.length < segments.length) return null;
  return params;
}

/** True when two routes derive the same pattern and mode. */
export function isConflict(a: RouteNode, b: RouteNode): boolean {
  return a.mode === b.mode && a.path === b.path && a.kind === b.kind;
}

/**
 * Match a pathname against a tree. Returns `null` when no page matches;
 * callers render the generated not-found node in that case.
 */
export function matchRoute(
  tree: RouteTree,
  pathname: string
): RouteMatchResult | null {
  const pathSegments = decodeSegments(pathname);
  if (pathSegments === null) return null;

  const layouts: RouteMatch[] = [];
  let page: RouteMatch | undefined;

  for (const node of tree.nodes) {
    if (node.kind === "page" && page !== undefined) continue;
    const params = matchSegments(node.segments, pathSegments, node.mode);
    if (params === null) continue;
    const match: RouteMatch = { node, params };
    if (node.kind === "layout") layouts.push(match);
    else page = match;
  }

  if (page === undefined) return null;
  layouts.sort((a, b) => a.node.segments.length - b.node.segments.length);
  const matches = [...layouts, page];
  const params: Record<string, string> = {};
  for (const match of matches) Object.assign(params, match.params);
  return {
    matches,
    params,
    pattern: page.node.path,
    rank: page.node.rank,
  };
}

/** Deprecated adapter: match one pattern against a pathname. */
export function matchPattern(
  pattern: string,
  pathname: string
): Record<string, string> | null {
  const pathSegments = decodeSegments(pathname);
  if (pathSegments === null) return null;
  return matchSegments(compileRoute(pattern).segments, pathSegments, "exact");
}
