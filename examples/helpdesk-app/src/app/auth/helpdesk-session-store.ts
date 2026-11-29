// Session persistence for the help desk: one shared in-process store for the
// auth controller, page middleware, API middleware, and WS upgrade path. The
// stable delegating handle lets tests swap the backing map between boots.

import { createMemorySessionStore, type SessionStore } from "@kwiva/auth";

let backing: SessionStore = createMemorySessionStore();

/** Stable store handle (delegates to the current backing map). */
export const HelpdeskSessionStore: SessionStore = {
  get: (sessionId) => backing.get(sessionId),
  set: (session) => backing.set(session),
  delete: (sessionId) => backing.delete(sessionId),
};

/** Drop every session (tests). */
export function resetHelpdeskSessions(): void {
  backing = createMemorySessionStore();
}
