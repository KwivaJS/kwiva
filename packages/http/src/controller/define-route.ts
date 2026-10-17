// defineRoute — reusable route declaration factory (the `defineX` surface
// for single routes). Returns the options object the builder accepts, so a
// route can be declared once and mounted under several paths/prefixes:
//
//   const listPosts = defineRoute({ input, output, handler, summary: "…" });
//   api.get("/posts", listPosts);
//   api.get("/feed", listPosts);
//
// Contract routes type the handler from the contract's schemas (path-template
// params are unavailable here — declare inline at the builder for those).

import type { RouteHandler, RouteOptions } from "./define-controller";
import type { Contract, DefineContractRouteOptions } from "./define-contract";

export type DefineRouteOptions = RouteOptions & { handler: RouteHandler };

/** Declare a reusable contract route (typed handler, schema-only params). */
export function defineRoute<C extends Contract>(
  options: DefineContractRouteOptions<C>
): DefineContractRouteOptions<C>;
/** Declare a reusable route (returned as-is for the builder to mount). */
export function defineRoute(options: DefineRouteOptions): DefineRouteOptions;
export function defineRoute(
  options: DefineRouteOptions | DefineContractRouteOptions<Contract>
): DefineRouteOptions | DefineContractRouteOptions<Contract> {
  return options;
}
