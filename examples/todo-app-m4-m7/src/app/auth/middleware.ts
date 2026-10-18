import { guestOnly, requireAuth } from "@kwiva/auth";

import { TodoSessionStore } from "./session-store";
import { TodoUserStore } from "./users";

// Shared auth middleware. Every consumer (controllers and pages) must pass the
// SAME store and user lookup, so they live here once: `requireAuth` resolves
// `ctx.session`/`ctx.user` and installs the ambient auth scope (so
// `can("todos.update", todo)` works downstream); `guestOnly` is its inverse for
// the login page (`redirectTo` sends authenticated visitors home).
export const RequireAuth = requireAuth({
  users: TodoUserStore,
  store: TodoSessionStore,
});

export const GuestOnly = guestOnly({
  users: TodoUserStore,
  store: TodoSessionStore,
  redirectTo: "/",
});
