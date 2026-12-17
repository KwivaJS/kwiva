// HTTP router — a per-method radix tree whose nodes hold a static segment map,
// plus a top-level static Map fast path. Matching precedence is
// static > param > wildcard at every depth, independent of registration order,
// with backtracking when a preferred branch dead-ends. `params` is allocated
// only when a dynamic segment actually matches; static hits share one frozen
// empty object.

interface RouteNode<T> {
  readonly staticChildren: Map<string, RouteNode<T>>;
  paramChild?: RouteNode<T>;
  wildcardChild?: RouteNode<T>;
  handlers?: Map<string, HandlerEntry<T>>;
}

/** One terminal handler: the payload plus the ordered param names. */
interface HandlerEntry<T> {
  readonly route: T;
  /** Param names in capture order; `"*"` is the trailing wildcard. */
  readonly paramNames: readonly string[];
}

export type RouterMatch<T> =
  | {
      readonly type: "match";
      readonly route: T;
      readonly params: Record<string, string>;
    }
  | { readonly type: "method"; readonly allowed: string[] }
  | { readonly type: "none" };

/** Shared empty params for static routes (never mutated). */
export const EMPTY_PARAMS: Readonly<Record<string, string>> = Object.freeze({});

function newNode<T>(): RouteNode<T> {
  return { staticChildren: new Map() };
}

/** Normalize a path: collapse `//`, drop the trailing slash (except root). */
export function normalizePath(path: string): string {
  if (path === "" || path === "/") return "/";
  let out = path;
  if (out.includes("//")) {
    const parts = out.split("/").filter((part) => part !== "");
    out = `/${parts.join("/")}`;
  }
  if (out.length > 1 && out.endsWith("/")) out = out.slice(0, -1);
  return out === "" ? "/" : out;
}

function segmentsOf(path: string): string[] {
  if (path === "/" || path === "") return [];
  const out: string[] = [];
  for (const part of path.split("/")) if (part !== "") out.push(part);
  return out;
}

/** First non-empty segment index at/after `start`, or -1 at the end. */
function segmentStart(path: string, start: number): number {
  let index = start;
  while (index < path.length && path.charCodeAt(index) === 47) index += 1;
  return index < path.length ? index : -1;
}

/** Exclusive end of the segment that starts at `start`. */
function segmentEnd(path: string, start: number): number {
  const slash = path.indexOf("/", start);
  return slash === -1 ? path.length : slash;
}

/** Remaining path as decoded segments joined by "/" (wildcard capture). */
function restOf(path: string, start: number): string {
  let out = "";
  let index = start;
  for (;;) {
    const from = segmentStart(path, index);
    if (from === -1) return out;
    const to = segmentEnd(path, from);
    const segment = decodeSegment(path.slice(from, to));
    out = out === "" ? segment : `${out}/${segment}`;
    index = to;
  }
}

function decodeSegment(segment: string): string {
  // Percent-decoding is only needed when an escape is present; plain path
  // segments (the common case) pass through untouched.
  if (!segment.includes("%")) return segment;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function isStatic(segments: readonly string[]): boolean {
  for (const segment of segments) {
    if (segment === "*" || segment.startsWith(":")) return false;
  }
  return true;
}

/**
 * Route table: register `method + path` once, match many times. Generic over
 * the payload so the HTTP kernel stores compiled routes and tests store
 * strings.
 */
export class Router<T> {
  readonly #static = new Map<string, Map<string, HandlerEntry<T>>>();
  readonly #root: RouteNode<T> = newNode();
  readonly #routes: T[] = [];

  /** Register one route. Duplicate method + path is a configuration error. */
  add(method: string, path: string, route: T): void {
    const normalized = normalizePath(path);
    const segments = segmentsOf(normalized);
    const paramNames: string[] = [];
    let node = this.#root;
    for (const [index, segment] of segments.entries()) {
      if (segment === "*") {
        if (index !== segments.length - 1) {
          throw new Error(`wildcard must be the last segment: ${path}`);
        }
        node.wildcardChild ??= newNode();
        node = node.wildcardChild;
        paramNames.push("*");
      } else if (segment.startsWith(":")) {
        node.paramChild ??= newNode();
        node = node.paramChild;
        paramNames.push(segment.slice(1));
      } else {
        let child = node.staticChildren.get(segment);
        if (child === undefined) {
          child = newNode();
          node.staticChildren.set(segment, child);
        }
        node = child;
      }
    }
    node.handlers ??= new Map();
    // Last registration wins (page fallbacks intentionally share a path with
    // controller routes; the manifest rejects real duplicates beforehand).
    const isNew = !node.handlers.has(method);
    const entry: HandlerEntry<T> = { route, paramNames };
    node.handlers.set(method, entry);
    if (isNew) this.#routes.push(route);
    if (isStatic(segments)) {
      let byMethod = this.#static.get(method);
      if (byMethod === undefined) {
        byMethod = new Map();
        this.#static.set(method, byMethod);
      }
      byMethod.set(normalized, entry);
    }
  }

  /** True when `method + path` is registered. */
  has(method: string, path: string): boolean {
    const normalized = normalizePath(path);
    return this.#static.get(method)?.has(normalized) === true;
  }

  /** Match one method: static map first, then the radix walk. */
  match(method: string, pathname: string): RouterMatch<T> {
    const direct = this.staticRoute(method, pathname);
    if (direct !== undefined) {
      return { type: "match", route: direct, params: EMPTY_PARAMS };
    }
    const hit = this.#walk(this.#root, method, pathname, 0, undefined);
    if (hit !== undefined) {
      const params: Record<string, string> = {};
      const names = hit.entry.paramNames;
      for (let index = 0; index < names.length; index += 1) {
        params[names[index] as string] = hit.values[index] as string;
      }
      return { type: "match", route: hit.entry.route, params };
    }
    const allowed = new Set<string>();
    this.#collectAllowed(this.#root, pathname, 0, allowed);
    if (allowed.size === 0) return { type: "none" };
    return { type: "method", allowed: [...allowed].sort() };
  }

  /**
   * Static-only match returning the payload directly (no match wrapper): the
   * kernel's hot path for fixed paths. Normalizes trailing / repeated slashes
   * the same way `match` does.
   */
  staticRoute(method: string, pathname: string): T | undefined {
    const byMethod = this.#static.get(method);
    if (byMethod === undefined) return undefined;
    const direct = byMethod.get(pathname);
    if (direct !== undefined) return direct.route;
    if (
      pathname.length > 1 &&
      (pathname.endsWith("/") || pathname.includes("//"))
    ) {
      return byMethod.get(normalizePath(pathname))?.route;
    }
    return undefined;
  }

  /**
   * Method-agnostic match (OPTIONS preflight): the first route reachable by
   * the same precedence rules, with its params.
   */
  matchAny(
    pathname: string
  ): { route: T; params: Record<string, string> } | undefined {
    const hit = this.#walkAny(this.#root, pathname, 0, undefined);
    if (hit === undefined) return undefined;
    const params: Record<string, string> = {};
    const names = hit.entry.paramNames;
    for (let index = 0; index < names.length; index += 1) {
      params[names[index] as string] = hit.values[index] as string;
    }
    return { route: hit.entry.route, params };
  }

  /** Every registered payload, in registration order. */
  entries(): readonly T[] {
    return this.#routes;
  }

  get size(): number {
    return this.#routes.length;
  }

  #walk(
    node: RouteNode<T>,
    method: string,
    path: string,
    start: number,
    values: string[] | undefined
  ): { entry: HandlerEntry<T>; values: string[] } | undefined {
    const from = segmentStart(path, start);
    if (from === -1) {
      // "*" is the method-agnostic handler (raw mounts, e.g. an auth prefix).
      const entry = node.handlers?.get(method) ?? node.handlers?.get("*");
      return entry === undefined ? undefined : { entry, values: values ?? [] };
    }
    const to = segmentEnd(path, from);
    const segment = path.slice(from, to);
    const staticChild = node.staticChildren.get(segment);
    if (staticChild !== undefined) {
      const hit = this.#walk(staticChild, method, path, to, values);
      if (hit !== undefined) return hit;
    }
    if (node.paramChild !== undefined) {
      const captured = values ?? [];
      captured.push(decodeSegment(segment));
      const hit = this.#walk(node.paramChild, method, path, to, captured);
      if (hit !== undefined) return hit;
      captured.pop();
    }
    const wildcard = node.wildcardChild;
    if (wildcard !== undefined) {
      const entry =
        wildcard.handlers?.get(method) ?? wildcard.handlers?.get("*");
      if (entry !== undefined) {
        const captured = values ?? [];
        captured.push(restOf(path, from));
        return { entry, values: captured };
      }
    }
    return undefined;
  }

  #collectAllowed(
    node: RouteNode<T>,
    path: string,
    start: number,
    out: Set<string>
  ): void {
    const from = segmentStart(path, start);
    if (from === -1) {
      if (node.handlers !== undefined) {
        for (const key of node.handlers.keys()) if (key !== "*") out.add(key);
      }
      return;
    }
    const to = segmentEnd(path, from);
    const segment = path.slice(from, to);
    const staticChild = node.staticChildren.get(segment);
    if (staticChild !== undefined)
      this.#collectAllowed(staticChild, path, to, out);
    if (node.paramChild !== undefined)
      this.#collectAllowed(node.paramChild, path, to, out);
    if (node.wildcardChild !== undefined) {
      if (node.wildcardChild.handlers !== undefined) {
        for (const key of node.wildcardChild.handlers.keys()) out.add(key);
      }
    }
  }

  #walkAny(
    node: RouteNode<T>,
    path: string,
    start: number,
    values: string[] | undefined
  ): { entry: HandlerEntry<T>; values: string[] } | undefined {
    const from = segmentStart(path, start);
    if (from === -1) {
      const entry = node.handlers?.values().next().value;
      return entry === undefined ? undefined : { entry, values: values ?? [] };
    }
    const to = segmentEnd(path, from);
    const segment = path.slice(from, to);
    const staticChild = node.staticChildren.get(segment);
    if (staticChild !== undefined) {
      const hit = this.#walkAny(staticChild, path, to, values);
      if (hit !== undefined) return hit;
    }
    if (node.paramChild !== undefined) {
      const captured = values ?? [];
      captured.push(decodeSegment(segment));
      const hit = this.#walkAny(node.paramChild, path, to, captured);
      if (hit !== undefined) return hit;
      captured.pop();
    }
    const wildcard = node.wildcardChild;
    const entry = wildcard?.handlers?.values().next().value;
    if (wildcard !== undefined && entry !== undefined) {
      const captured = values ?? [];
      captured.push(restOf(path, from));
      return { entry, values: captured };
    }
    return undefined;
  }
}
