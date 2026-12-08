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

/** Specificity values (higher wins): static > dynamic > optional > splat. */
const RANK = { static: 3, dynamic: 2, optional: 1, splat: 0 } as const;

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
      const optional = raw.endsWith("?");
      const name = optional ? raw.slice(1, -1) : raw.slice(1);
      if (name === "") {
        throw new TypeError(
          `route segment "${raw}" declares no parameter name`
        );
      }
      segments.push({ kind: optional ? "optional" : "dynamic", value: name });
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

/** Recursive backtracking match; optional segments may consume or skip. */
function matchFrom(
  segments: readonly CompiledSegment[],
  pathSegments: readonly string[],
  mode: "exact" | "prefix",
  segIndex: number,
  pathIndex: number,
  params: Record<string, string>
): Record<string, string> | null {
  const segment = segments[segIndex];
  if (segment === undefined) {
    if (mode === "exact" && pathIndex !== pathSegments.length) return null;
    return params;
  }
  if (segment.kind === "splat") {
    return { ...params, "*": pathSegments.slice(pathIndex).join("/") };
  }
  const actual = pathSegments[pathIndex];
  if (segment.kind === "optional") {
    if (actual !== undefined) {
      const consumed = matchFrom(
        segments,
        pathSegments,
        mode,
        segIndex + 1,
        pathIndex + 1,
        { ...params, [segment.value]: actual }
      );
      if (consumed !== null) return consumed;
    }
    return matchFrom(
      segments,
      pathSegments,
      mode,
      segIndex + 1,
      pathIndex,
      params
    );
  }
  if (actual === undefined) return null;
  if (segment.kind === "dynamic") {
    return matchFrom(
      segments,
      pathSegments,
      mode,
      segIndex + 1,
      pathIndex + 1,
      {
        ...params,
        [segment.value]: actual,
      }
    );
  }
  if (segment.value !== actual) return null;
  return matchFrom(
    segments,
    pathSegments,
    mode,
    segIndex + 1,
    pathIndex + 1,
    params
  );
}

/**
 * Match compiled segments against a decoded pathname. `prefix` allows the
 * path to continue past the pattern (layouts); `exact` requires equal length.
 * Optional segments (`:id?`) match zero or one segment, anywhere in the path.
 */
export function matchSegments(
  segments: readonly CompiledSegment[],
  pathSegments: readonly string[],
  mode: "exact" | "prefix"
): Record<string, string> | null {
  return matchFrom(segments, pathSegments, mode, 0, 0, {});
}

/** True when two routes derive the same pattern and mode. */
export function isConflict(a: RouteNode, b: RouteNode): boolean {
  return a.mode === b.mode && a.path === b.path && a.kind === b.kind;
}

/** Layout chain for a winning page: tree ancestors, else prefix fallback. */
function layoutChain(
  tree: RouteTree,
  page: RouteMatch,
  pathSegments: readonly string[]
): RouteMatch[] {
  if (page.node.parentId !== null) {
    const byId = new Map(tree.nodes.map((node) => [node.id, node]));
    const seen = new Set([page.node.id]);
    const ancestors: RouteNode[] = [];
    let current = byId.get(page.node.parentId);
    while (current !== undefined && !seen.has(current.id)) {
      seen.add(current.id);
      ancestors.push(current);
      current =
        current.parentId !== null ? byId.get(current.parentId) : undefined;
    }
    ancestors.reverse();
    const chain: RouteMatch[] = [];
    for (const ancestor of ancestors) {
      if (ancestor.kind !== "layout") continue;
      const params = matchSegments(
        ancestor.segments,
        pathSegments,
        ancestor.mode
      );
      if (params !== null) chain.push({ node: ancestor, params });
    }
    return chain;
  }
  const layouts: RouteMatch[] = [];
  for (const node of tree.nodes) {
    if (node.kind !== "layout") continue;
    const params = matchSegments(node.segments, pathSegments, node.mode);
    if (params !== null) layouts.push({ node, params });
  }
  layouts.sort((a, b) => a.node.segments.length - b.node.segments.length);
  return layouts;
}

/**
 * Match a pathname against a tree. Returns `null` when no page matches;
 * callers render the generated not-found node in that case. The layout
 * chain follows the winning page's tree ancestors when it has a parent,
 * falling back to prefix-matched layouts for parentless trees.
 */
export function matchRoute(
  tree: RouteTree,
  pathname: string
): RouteMatchResult | null {
  const pathSegments = decodeSegments(pathname);
  if (pathSegments === null) return null;

  let page: RouteMatch | undefined;

  for (const node of tree.nodes) {
    if (node.kind !== "page" || page !== undefined) continue;
    const params = matchSegments(node.segments, pathSegments, node.mode);
    if (params === null) continue;
    page = { node, params };
  }

  if (page === undefined) return null;
  const matches = [...layoutChain(tree, page, pathSegments), page];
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
