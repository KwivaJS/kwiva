import { getSession, resolveSessionParams } from "@kwiva/auth";
import { defineMiddleware } from "@kwiva/http";

import { TodoSessionStore } from "../../auth/session-store";
import { TodoUserStore } from "../../auth/users";

// LoadSessionMiddleware — optional auth for public pages.
//
// `/` is public yet greets a signed-in visitor, so its `load` needs
// `ctx.session` / `ctx.user` without `requireAuth`'s 401 gate. This reads the
// session cookie, resolves the user when it still exists, and continues
// anonymously otherwise. Guarded pages keep `EnsureAuthenticatedMiddleware`,
// which also installs the ambient policy scope behind `ctx.can`.
export const LoadSessionMiddleware = defineMiddleware(async (ctx, next) => {
  const params = resolveSessionParams(ctx, { store: TodoSessionStore });
  const session = await getSession(ctx.request, params);
  if (session === null) return next();
  const user = await TodoUserStore.findById(session.userId);
  if (user === null) return next();
  return next({ session, user });
});
