// Router value built once per visit function: navigation commands plus
// blocker registration for the hydration runtime.

import type { RouteBlocker, Router, RouterEvents } from "./navigation";
import type { VisitFunction } from "./visit";

/** Compose the imperative router surface around one visit function. */
export function createRouter(
  visit: VisitFunction,
  events: RouterEvents,
  blockers: Set<RouteBlocker>
): Router {
  return {
    visit,
    reload: () =>
      visit(window.location.pathname + window.location.search, {
        replace: true,
      }),
    back: () => window.history.back(),
    on: (event, listener) => events.on(event, listener),
    abort: () => visit.abort(),
    block: (blocker) => {
      blockers.add(blocker);
      return () => {
        blockers.delete(blocker);
      };
    },
  };
}
