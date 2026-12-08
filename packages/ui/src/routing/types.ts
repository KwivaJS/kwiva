// Route tree contracts — shared by the server fallback, browser router, and
// codegen. Pure data only: no engines, no app imports, no filesystem.

/** How a node consumes a pathname. */
export type RouteMatchMode = "exact" | "prefix";

/** Static/dynamic/optional/splat segment kinds used by the matcher. */
export type RouteSegmentKind = "static" | "dynamic" | "optional" | "splat";

/** One compiled path segment. */
export interface CompiledSegment {
  readonly kind: RouteSegmentKind;
  readonly value: string;
}

/** One route node in the generated tree. */
export interface RouteNode {
  readonly id: string;
  readonly kind: "layout" | "page" | "notFound";
  /** Declared path (`/posts/:id`, or a layout prefix). */
  readonly path: string;
  /** Compiled segments. */
  readonly segments: readonly CompiledSegment[];
  /** Specificity vector, compared segment-by-segment. */
  readonly rank: readonly number[];
  /** Template param names (`id`, `*`). */
  readonly params: readonly string[];
  /** Exact pages / prefix layouts. */
  readonly mode: RouteMatchMode;
  readonly parentId: string | null;
  readonly children: readonly string[];
  /** App-relative source file. */
  readonly source: string;
}

/** Generated route tree. Nodes are sorted by rank descending. */
export interface RouteTree {
  readonly nodes: readonly RouteNode[];
  readonly pageIds: readonly string[];
}

/** One matched node and its extracted params. */
export interface RouteMatch {
  readonly node: RouteNode;
  readonly params: Record<string, string>;
}

/** Result of a successful `matchRoute`. */
export interface RouteMatchResult {
  /** Root → leaf; layouts first, then the winning page. */
  readonly matches: readonly RouteMatch[];
  /** Merged params across the match chain (leaf wins). */
  readonly params: Record<string, string>;
  /** Winning page pattern (or the not-found pattern). */
  readonly pattern: string;
  readonly rank: readonly number[];
}
