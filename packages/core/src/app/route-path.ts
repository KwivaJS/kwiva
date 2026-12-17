// Route-path joining — the single home for composing a prefix with a path.
//
// `@kwivajs/http`'s controller builder and `@kwivajs/core`'s module system both
// need identical semantics (module prefix + controller/page path), so the
// pure helper lives in core and http imports it.

/**
 * Join a route prefix with a path: trim a trailing `/` from the prefix, keep
 * the path's leading `/` from doubling, and treat `/` as "no path".
 * `:param` and `*` segments pass through untouched.
 */
export function joinRoutePath(prefix: string, path: string): string {
  const cleanPrefix =
    prefix === "/" ? "" : prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
  if (path === "/") return cleanPrefix === "" ? "/" : cleanPrefix;
  return `${cleanPrefix}${path.startsWith("/") ? path : `/${path}`}`;
}
