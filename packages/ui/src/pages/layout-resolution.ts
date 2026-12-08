// Layout resolution — folder convention over src/ui/layouts/ (M4, 4.2).
//
// ADR-0013 D3 + ADR-0014 D4: `root.tsx` wraps every page; a path-mirrored
// file scopes its subtree (`admin.tsx` → `/admin/**`); the deepest match
// wraps the page first and ancestors compose outward. Layouts are plain
// components — default export preferred, first function export otherwise.
// `layouts/admin/index.tsx` aliases `layouts/admin.tsx`.

import type { ReactElement, ReactNode } from "react";

import type { Session } from "@kwiva/core";
import type { HttpContext } from "@kwiva/http";

import { matchPattern } from "../routing/match";

/** Props the renderer injects into every layout. */
export interface LayoutProps {
  children: ReactNode;
  /** Auth session (null when anonymous or unauthed). */
  session: Session | null;
  /** The request pathname (`/posts/7`). */
  url: string;
  /** Matched path params (`{ id: "7" }`). */
  params: Record<string, string>;
  /**
   * Per-render query client from `@kwiva/client` (SSR only, opaque here).
   * The generated root layout forwards it to `ClientProvider`.
   */
  queryClient?: unknown;
  /**
   * Dehydrated query state for the initial hydration render (opaque here).
   * Undefined on soft navigation, where the browser query cache persists.
   */
  queryState?: unknown;
  /** This layout's own `load(ctx)` result (absent when it declares none). */
  data?: Record<string, unknown>;
}

/** A layout component (plain function component). */
export type LayoutComponent = (props: LayoutProps) => ReactElement | null;

/** A layout loader: a layout module may export `load` beside its component. */
export type LayoutLoad = (
  ctx: HttpContext
) => Promise<Record<string, unknown>> | Record<string, unknown>;

/** Pick a layout module's `load` export, when it declares one. */
export function layoutLoader(
  module: Record<string, unknown>
): LayoutLoad | undefined {
  const load = module["load"];
  return typeof load === "function" ? (load as LayoutLoad) : undefined;
}

/** One discovered layout module (relative POSIX path + imports). */
export interface DiscoveredLayout {
  /** Relative to `src/ui/layouts/`, e.g. `admin/users.tsx`. */
  readonly path: string;
  readonly module: Record<string, unknown>;
}

/** A resolved layout: its mirror path + component. */
export interface ResolvedLayout {
  /** Discovered layout path (key for per-layout loader data). */
  readonly path: string;
  /** Mirror path segments, e.g. `["admin", "users"]` (`[]` = root). */
  readonly segments: ReadonlyArray<string>;
  readonly component: LayoutComponent;
}

/** Strip extension + trailing `/index` → mirror segments. */
export function layoutSegments(relativePath: string): string[] {
  const normalized = relativePath.split("\\").join("/");
  const withoutExt = normalized.replace(/\.(tsx|ts|jsx|js|mjs|cjs)$/, "");
  const parts = withoutExt.split("/").filter(Boolean);
  if (parts.length > 1 && parts[parts.length - 1] === "index") {
    parts.pop();
  }
  // Top-level `root.tsx` is the `[]` mirror — it wraps every page.
  if (parts.length === 1 && parts[0] === "root") return [];
  return parts;
}

/** Pick the layout component from a module (default ?? first function). */
export function layoutComponent(
  module: Record<string, unknown>,
  displayPath: string
): LayoutComponent {
  const exported =
    module["default"] ?? module["Layout"] ?? firstFunctionExport(module);
  if (typeof exported !== "function") {
    throw new TypeError(
      `layout "${displayPath}" exports no component (default export preferred)`
    );
  }
  return exported as LayoutComponent;
}

function firstFunctionExport(module: Record<string, unknown>): unknown {
  for (const value of Object.values(module)) {
    if (typeof value === "function") return value;
  }
  return undefined;
}

/**
 * Resolve the layout chain for a concrete pathname (`/admin/users/7`):
 * root first in the array, deepest match LAST (the renderer wraps the page
 * with the last entry first, composing outward). Matching runs against the
 * URL — not the route pattern — so `posts/recent.tsx` never wraps
 * `/posts/7`.
 */
export function resolveLayouts(
  pathname: string,
  layouts: ReadonlyArray<DiscoveredLayout>
): ResolvedLayout[] {
  const pageSegments = pathname.split("/").filter(Boolean);
  const resolved: ResolvedLayout[] = [];
  for (const layout of layouts) {
    const segments = layoutSegments(layout.path);
    if (!isPrefix(segments, pageSegments)) continue;
    // `root.tsx` is the `[]` mirror — always in scope.
    resolved.push({
      path: layout.path,
      segments,
      component: layoutComponent(layout.module, layout.path),
    });
  }
  // Shallowest first (root), deepest last (wraps the page first).
  resolved.sort((a, b) => a.segments.length - b.segments.length);
  return resolved;
}

function isPrefix(prefix: string[], segments: string[]): boolean {
  if (prefix.length > segments.length) return false;
  for (let index = 0; index < prefix.length; index += 1) {
    if (prefix[index] !== segments[index]) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Path matching (params extraction for layouts + load)
// ---------------------------------------------------------------------------

/**
 * Match a derived pattern (`/posts/:id`, `/posts/:id?`, `/files/*`) against
 * a pathname via the shared ranked matcher. Returns params, or null.
 */
export function matchPath(
  pattern: string,
  pathname: string
): Record<string, string> | null {
  return matchPattern(pattern, pathname);
}
