import { guestOnly, requireAuth } from "@kwivajs/auth";

// Shared auth middleware. Better Auth resolves the session from the request
// cookies; `requireAuth` installs `ctx.session`/`ctx.user` and the ambient
// auth scope (so `can("todos.update", todo)` works downstream). `guestOnly`
// is its inverse for the login page (`redirectTo` sends authenticated
// visitors home).
export const RequireAuth = requireAuth();

export const GuestOnly = guestOnly({ redirectTo: "/" });
