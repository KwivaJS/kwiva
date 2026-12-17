// After-handle — route-level `afterHandle` hooks.

import type { RouteDefinition } from "../controller/define-controller";
import { getKwiva } from "./context";

/** Compile route-level afterHandle hooks to one handle-phase callback. */
export function compileAfterHandle(
  route: RouteDefinition
): (engineCtx: object) => Promise<void> {
  return async (engineCtx: object) => {
    const kwiva = getKwiva(engineCtx);
    for (const fn of route.afterHandle) {
      await fn(kwiva);
    }
  };
}
