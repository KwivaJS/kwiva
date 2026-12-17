// `src/config/pages.ts` — server-only page middleware (ADR-0013).
//
// Page modules stay isomorphic; the boot seam injects this middleware into the
// matching page routes it compiles into the fallback pages controller.

/** One page pattern's middleware, or undefined to leave it untouched. */
export type PageMiddlewareFactory = (pattern: string) => object[] | undefined;

/** The `pages` config section shape. */
export interface PagesConfig {
  /**
   * Middleware keyed by discovered page pattern (`/`, `/login`, `/:id`, …).
   * Return undefined or an empty array to leave the page untouched.
   */
  middleware?: PageMiddlewareFactory;
}

/**
 * Validate a `pages` config section. Throws `TypeError` on a malformed value
 * so boot fails loudly instead of silently dropping the middleware.
 */
export function validatePagesConfig(section: unknown): PagesConfig {
  if (
    typeof section !== "object" ||
    section === null ||
    Array.isArray(section)
  ) {
    throw new TypeError("pages config must be an object");
  }
  const middleware = (section as Record<string, unknown>)["middleware"];
  if (middleware !== undefined && typeof middleware !== "function") {
    throw new TypeError("pages.middleware must be a function");
  }
  return middleware === undefined
    ? {}
    : { middleware: middleware as PageMiddlewareFactory };
}
