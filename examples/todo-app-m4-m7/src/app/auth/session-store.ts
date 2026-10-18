// Session persistence for the example — the in-process memory store (M5).
//
// The auth controller and the page middleware must share one store, else a
// login cookie resolves in one and not the other. A stable delegating handle
// keeps the module-level middleware wired while `resetSessions()` swaps the
// backing map between tests.

import { createMemorySessionStore, type SessionStore } from "@kwiva/auth";

let backing: SessionStore = createMemorySessionStore();

/** Stable store handle (delegates to the current backing map). */
export const TodoSessionStore: SessionStore = {
  get: (sessionId) => backing.get(sessionId),
  set: (session) => backing.set(session),
  delete: (sessionId) => backing.delete(sessionId),
};

/** Drop every session (tests). */
export function resetSessions(): void {
  backing = createMemorySessionStore();
}
