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

import type { HttpContext } from "@kwiva/http";
import type { Middleware } from "@kwiva/http";

/** Load context: the full pipeline ctx (params, session/user when authed). */
export type PageLoadContext = HttpContext;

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
export interface DefinePageOptions<TProps = Record<string, unknown>> {
  /** Prefetch data (server on first paint, client on soft navigation). */
  readonly load?: (ctx: PageLoadContext) => Promise<TProps> | TProps;
  /** Render the loaded props. */
  readonly render: (props: TProps) => ReactElement | null;
  /** Document head (static or derived from the loaded props). */
  readonly head?: PageHead | ((props: TProps) => PageHead);
  /** Pipeline middleware (runs before `load`). */
  readonly middleware?: ReadonlyArray<Middleware>;
}

/** A defined page. Identity is the object reference. */
export interface Page<TProps = Record<string, unknown>> {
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
  readonly middleware: ReadonlyArray<Middleware>;
}

/** Define a page (discovered form — route derives from the file). */
export function definePage<TProps = Record<string, unknown>>(
  options: DefinePageOptions<TProps>
): Page<TProps>;
/** Define a page (additive form — explicit path wins). */
export function definePage<TProps = Record<string, unknown>>(
  path: string,
  options: DefinePageOptions<TProps>
): Page<TProps>;
export function definePage<TProps = Record<string, unknown>>(
  pathOrOptions: string | DefinePageOptions<TProps>,
  maybeOptions?: DefinePageOptions<TProps>
): Page<TProps> {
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

/** Resolve a page's head (static or derived from props). */
export function resolveHead<TProps>(
  page: Page<TProps>,
  props: TProps
): PageHead {
  if (typeof page.head === "function") return page.head(props);
  return page.head ?? {};
}
