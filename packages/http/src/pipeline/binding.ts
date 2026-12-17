// Route model binding — resolve `:param` segments to model records before
// hooks/handler run (`api.get("/:post", { bind: { post: Post } })`). Missing
// records 404. Bound values land on `ctx.bound` (and stay in `ctx.params`).

import { KwivaError } from "@kwivajs/core";
import type { RouteDefinition } from "../controller/define-controller";
import type { HttpContext } from "./context";

/** Resolve every declared binding for the route (in declaration order). */
export async function resolveBindings(
  route: RouteDefinition,
  ctx: HttpContext
): Promise<void> {
  const bind = route.bind;
  if (bind === undefined) return;
  for (const [param, model] of Object.entries(bind)) {
    const raw = ctx.params[param];
    if (raw === undefined) continue;
    const found = await model.find(raw);
    if (found === null || found === undefined)
      throw new KwivaError("NOT_FOUND", `No record found for ":${param}"`);
    ctx.bound[param] = found;
  }
}
