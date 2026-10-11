// defineRoute — reusable route declaration factory (the `defineX` surface
// for single routes). Returns the options object the builder accepts, so a
// route can be declared once and mounted under several paths/prefixes:
//
//   const listPosts = defineRoute({ input, output, handler, summary: "…" });
//   api.get("/posts", listPosts);
//   api.get("/feed", listPosts);

import type { RouteHandler, RouteOptions } from "./define-controller";

export type DefineRouteOptions = RouteOptions & { handler: RouteHandler };

/** Declare a reusable route (returned as-is for the builder to mount). */
export function defineRoute(options: DefineRouteOptions): DefineRouteOptions {
  return options;
}
