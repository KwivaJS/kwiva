import { defineMiddleware } from "@kwivajs/http";

import { RequireAuth } from "../../auth/middleware";

const wantsHtml = (accept: string | undefined): boolean =>
  accept !== undefined && accept.includes("text/html");

// EnsureAuthenticatedMiddleware — the page-facing variant of `requireAuth`.
//
// Pages want a browser conversation, not a JSON 401: run the real auth gate
// (so `ctx.user`, `ctx.session`, and the ambient policy scope are installed
// exactly as for API routes), then translate an anonymous rejection into a
// redirect to the login page. API routes keep `RequireAuth` directly and get
// the standard 401 body.
export const EnsureAuthenticatedMiddleware = defineMiddleware(
  async (ctx, next) => {
    const result = await RequireAuth.step(ctx, next);
    if (
      result instanceof Response &&
      result.status === 401 &&
      wantsHtml(ctx.headers["accept"])
    ) {
      return ctx.redirect("/login");
    }
    return result;
  }
);
