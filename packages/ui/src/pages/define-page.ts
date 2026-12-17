// definePage — server-rendered UI units (M4, batch 4.2).
//
// Const name IS the identity (no string name argument for discovered pages);
// const names should end with `Page` (`PostsIndexPage`). Two forms
// (ADR-0014): discovered pages declare no path (`definePage({ load, render
// })` — the route derives from the file); additive/out-of-tree pages keep
// the explicit form (`definePage(path, { load, render })`) — explicit wins.
//
// `load(ctx)` prefetches on the server (first paint) or the client (soft
// navigation); its result feeds `render`. Pages participate in the request
// pipeline like routes: `middleware` runs before `load` (auth, policies).
// `redirect()` / `notFound()` throw control-flow errors the renderer maps
// to 302 / 404 responses.

import type { ReactElement } from "react";

import type { StandardSchema } from "@kwivajs/core";
import type { HttpContext, Middleware } from "@kwivajs/http";

/**
 * Load context: the full pipeline ctx (params, session/user when authed),
 * plus per-layout loader results keyed by discovered layout path.
 */
export type PageLoadContext = HttpContext & {
  /** Validated search of the request (assigned before `beforeLoad`). */
  readonly search?: Record<string, unknown>;
  readonly layoutData?: Readonly<Record<string, Record<string, unknown>>>;
};

/** Input for `loaderDeps`: the matched params + raw search of the visit. */
export interface PageLoaderDepsContext {
  readonly params: Record<string, string>;
  readonly search: Record<string, unknown>;
}

/** `<head>` contents for the page (`12-ui.md#document-head`). */
export interface PageHead {
  title?: string;
  meta?: ReadonlyArray<{
    readonly name?: string;
    readonly property?: string;
    readonly content: string;
  }>;
  link?: ReadonlyArray<Record<string, string>>;
  /** Canonical URL (`<link rel="canonical">`). */
  canonical?: string;
  /** Structured-data payload(s) emitted as `application/ld+json`. */
  jsonLd?: unknown | ReadonlyArray<unknown>;
  /** Robots directive (e.g. `noindex`). */
  robots?: string;
}

/** Options accepted by `definePage`. */
export interface DefinePageOptions<
  TProps = Record<string, unknown>,
  TSearch = Record<string, unknown>,
> {
  /** Prefetch data (server on first paint, envelope on soft navigation). */
  readonly load?: (ctx: PageLoadContext) => Promise<TProps> | TProps;
  /** Render the loaded props. */
  readonly render: (props: TProps) => ReactElement | null;
  /** Document head (static or derived from the loaded props). */
  readonly head?: PageHead | ((props: TProps) => PageHead);
  /** Pipeline middleware (inline or named refs resolved at boot). */
  readonly middleware?: ReadonlyArray<Middleware | string>;
  /** Validate and parse query params before `load`/`render`. */
  readonly validateSearch?: StandardSchema<TSearch>;
  /** Runs before `load`; may throw `redirect()` / `notFound()`. */
  readonly beforeLoad?: (ctx: PageLoadContext) => void | Promise<void>;
  /** Route-level error boundary. */
  readonly errorComponent?: (
    error: unknown,
    reset: () => void
  ) => ReactElement | null;
  /** Route-level pending boundary. */
  readonly pendingComponent?: () => ReactElement | null;
  /** Route-level not-found boundary. */
  readonly notFoundComponent?: () => ReactElement | null;
  /**
   * Cache partitioning: only the returned deps (plus the URL) form the
   * soft-visit cache key, so irrelevant search changes can reuse the entry.
   */
  readonly loaderDeps?: (ctx: PageLoaderDepsContext) => unknown;
  /** Milliseconds before a slow soft visit shows `pendingComponent`. */
  readonly pendingMs?: number;
  /** Cache and prefetch hints. */
  readonly staleTime?: number;
  readonly gcTime?: number;
  readonly preload?: "none" | "intent" | "render" | "viewport";
  /** Devtools/sitemap annotations. */
  readonly meta?: Record<string, unknown>;
}

/** A defined page. Identity is the object reference. */
export interface Page<
  TProps = Record<string, unknown>,
  TSearch = Record<string, unknown>,
> {
  readonly kind: "page";
  /**
   * Explicit path (additive pages only). Discovered pages leave this
   * undefined — the route derives from the file (ADR-0014).
   */
  readonly path: string | undefined;
  readonly load:
    ((ctx: PageLoadContext) => Promise<TProps> | TProps) | undefined;
  readonly render: (props: TProps) => ReactElement | null;
  readonly head: PageHead | ((props: TProps) => PageHead) | undefined;
  readonly middleware: ReadonlyArray<Middleware | string>;
  readonly validateSearch: StandardSchema<TSearch> | undefined;
  readonly beforeLoad:
    ((ctx: PageLoadContext) => void | Promise<void>) | undefined;
  readonly errorComponent:
    ((error: unknown, reset: () => void) => ReactElement | null) | undefined;
  readonly pendingComponent: (() => ReactElement | null) | undefined;
  readonly notFoundComponent: (() => ReactElement | null) | undefined;
  readonly loaderDeps: ((ctx: PageLoaderDepsContext) => unknown) | undefined;
  readonly pendingMs: number | undefined;
  readonly staleTime: number | undefined;
  readonly gcTime: number | undefined;
  readonly preload: "none" | "intent" | "render" | "viewport" | undefined;
  readonly meta: Record<string, unknown> | undefined;
}

/** Define a page (discovered form — route derives from the file). */
export function definePage<
  TProps = Record<string, unknown>,
  TSearch = Record<string, unknown>,
>(options: DefinePageOptions<TProps, TSearch>): Page<TProps, TSearch>;
/** Define a page (additive form — explicit path wins). */
export function definePage<
  TProps = Record<string, unknown>,
  TSearch = Record<string, unknown>,
>(
  path: string,
  options: DefinePageOptions<TProps, TSearch>
): Page<TProps, TSearch>;
export function definePage<
  TProps = Record<string, unknown>,
  TSearch = Record<string, unknown>,
>(
  pathOrOptions: string | DefinePageOptions<TProps, TSearch>,
  maybeOptions?: DefinePageOptions<TProps, TSearch>
): Page<TProps, TSearch> {
  const path = typeof pathOrOptions === "string" ? pathOrOptions : undefined;
  const options =
    typeof pathOrOptions === "string" ? maybeOptions : pathOrOptions;
  if (options === undefined || typeof options !== "object") {
    throw new TypeError("definePage requires an options object");
  }
  if (typeof options.render !== "function") {
    throw new TypeError("definePage requires a `render` function");
  }
  if (path !== undefined && (path === "" || !path.startsWith("/"))) {
    throw new TypeError(
      `definePage path must start with "/", got ${JSON.stringify(path)}`
    );
  }
  if (options.middleware !== undefined && !Array.isArray(options.middleware)) {
    throw new TypeError("definePage `middleware` must be an array");
  }
  return Object.freeze({
    kind: "page" as const,
    path,
    load: options.load,
    render: options.render,
    head: options.head,
    middleware: Object.freeze([...(options.middleware ?? [])]),
    validateSearch: options.validateSearch,
    beforeLoad: options.beforeLoad,
    errorComponent: options.errorComponent,
    pendingComponent: options.pendingComponent,
    notFoundComponent: options.notFoundComponent,
    loaderDeps: options.loaderDeps,
    pendingMs: options.pendingMs,
    staleTime: options.staleTime,
    gcTime: options.gcTime,
    preload: options.preload,
    meta: options.meta,
  });
}

// ---------------------------------------------------------------------------
// Control flow: redirect / notFound
// ---------------------------------------------------------------------------

/** Thrown by `redirect()`; the renderer maps it to a 302 response. */
export class PageRedirect extends Error {
  readonly path: string;
  readonly status: number;

  constructor(path: string, status = 302) {
    super(`redirect to ${path}`);
    this.name = "PageRedirect";
    this.path = path;
    this.status = status;
  }
}

/** Thrown by `badRequest()` or invalid search; maps to a 400 response. */
export class PageBadRequest extends Error {
  readonly fields: Record<string, string[]> | undefined;

  constructor(message = "Bad request", fields?: Record<string, string[]>) {
    super(message);
    this.name = "PageBadRequest";
    this.fields = fields;
  }
}

/** Thrown by `notFound()`; the renderer maps it to a 404 response. */
export class PageNotFound extends Error {
  constructor(message = "Not found") {
    super(message);
    this.name = "PageNotFound";
  }
}

/**
 * Redirect from `load` (or middleware): `redirect("/login")`.
 * Never returns — the renderer issues the redirect response.
 */
export function redirect(path: string, status = 302): never {
  throw new PageRedirect(path, status);
}

/**
 * Render the 404 shell from `load`: `if (!post) notFound()`.
 * Never returns — the renderer issues the 404 response.
 */
export function notFound(message?: string): never {
  throw new PageNotFound(message);
}

/** Fail validation with a 400 response. Never returns. */
export function badRequest(
  message?: string,
  fields?: Record<string, string[]>
): never {
  throw new PageBadRequest(message, fields);
}

/** Resolve a page's head (static or derived from props). */
export function resolveHead<TProps>(
  page: Page<TProps>,
  props: TProps
): PageHead {
  if (typeof page.head === "function") return page.head(props);
  return page.head ?? {};
}
