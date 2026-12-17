import { resolveAuthInstance, resolveSession } from "@kwivajs/auth";
import { defineMiddleware } from "@kwivajs/http";

// LoadSessionMiddleware — optional auth for public pages.
//
// `/` is public yet greets a signed-in visitor, so its `load` needs
// `ctx.session` / `ctx.user` without `requireAuth`'s 401 gate. This resolves
// the Better Auth session and continues anonymously when signed out. Guarded
// pages keep `EnsureAuthenticatedMiddleware`, which also installs the ambient
// policy scope behind `ctx.can`.
export const LoadSessionMiddleware = defineMiddleware(async (ctx, next) => {
  const instance = resolveAuthInstance(ctx, {});
  const { session, user } = await resolveSession(instance, ctx.request);
  if (session === null || user === null) return next();
  return next({ session, user });
});
