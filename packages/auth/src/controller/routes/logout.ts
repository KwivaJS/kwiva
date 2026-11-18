// POST /auth/logout — destroy the session + clear both cookies (M5, A2).

import type { ControllerBuilder } from "@kwiva/http";

import { logout } from "../../login";
import { requireAuth } from "../../middleware/require-auth";
import {
  jsonResponse,
  resolveIdentity,
  type AuthControllerOptions,
} from "../identity";

export function logoutRoute(
  api: ControllerBuilder,
  options: AuthControllerOptions
): void {
  api.post("/auth/logout", {
    middleware: [requireAuth(options)],
    handler: async (ctx) => {
      const { identity } = resolveIdentity(ctx, options);
      const cookies = await logout(ctx.session?.id ?? "", identity);
      return jsonResponse({ ok: true }, 200, [
        cookies.setCookie,
        cookies.rememberCookie,
      ]);
    },
  });
}
