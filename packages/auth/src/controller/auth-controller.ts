// createAuthController — login/logout/register endpoints (M5, A2).
//
// The Fortify-style suite: `POST /auth/login`, `POST /auth/logout`,
// `POST /auth/register`. Pairs with `sessionController` (`GET /session`,
// owned separately). Options fall back to the `auth` config section
// (`src/config/auth.ts`, validated) where unset; the register endpoint
// requires `register.createUser` (config or option), else 501.
//
// Handlers return `Response` directly (the pipeline passes Responses
// through) so `Set-Cookie` headers ride on the JSON body.

import { defineController, type Controller } from "@kwiva/http";

import type { AuthControllerOptions } from "./identity";
import { loginRoute } from "./routes/login";
import { logoutRoute } from "./routes/logout";
import { registerRoute } from "./routes/register";

export type { AuthControllerOptions };

/** Build the login/logout/register controller with explicit options. */
export function createAuthController(
  options: AuthControllerOptions = {}
): Controller {
  return defineController({
    routes: (api) => {
      loginRoute(api, options);
      logoutRoute(api, options);
      registerRoute(api, options);
    },
  });
}
