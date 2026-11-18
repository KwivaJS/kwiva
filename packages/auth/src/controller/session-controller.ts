// sessionController — the session endpoint (M5).
//
// Pairs with `useSession`: `GET /session` returns `{ user, session }` when
// authenticated, 401 (via `requireAuth`) otherwise. Pure-options factory so
// `make:` scaffolds (M8) can wrap it; the zero-arg `sessionController`
// resolves secret/store from the app context (config `auth` section + shared
// memory store).

import { defineController, type Controller } from "@kwiva/http";

import {
  requireAuth,
  type RequireAuthOptions,
} from "../middleware/require-auth";

export type SessionControllerOptions = RequireAuthOptions;

/** Build the session endpoint controller with explicit auth options. */
export function createSessionController(
  options: SessionControllerOptions = {}
): Controller {
  return defineController({
    routes: (api) => {
      api.get("/session", {
        middleware: [requireAuth(options)],
        handler: (ctx) => ({ user: ctx.user, session: ctx.session }),
      });
    },
  });
}

/** Zero-arg session endpoint (ambient config/store resolution). */
export const sessionController: Controller = createSessionController();
