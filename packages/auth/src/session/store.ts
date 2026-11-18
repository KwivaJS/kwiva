// Session/memory stores — the pluggable persistence seam (M5).

import type { Session, User } from "@kwiva/core";

/** Pluggable session persistence (memory default; redis-style later). */
export interface SessionStore {
  get(sessionId: string): Promise<Session | null> | Session | null;
  set(session: Session): Promise<void> | void;
  delete(sessionId: string): Promise<void> | void;
}

/** In-process session store (single-process dev/test default). */
export function createMemorySessionStore(): SessionStore {
  const sessions = new Map<string, Session>();
  return {
    get: (sessionId: string): Session | null => sessions.get(sessionId) ?? null,
    set: (session: Session): void => {
      sessions.set(session.id, { ...session });
    },
    delete: (sessionId: string): void => {
      sessions.delete(sessionId);
    },
  };
}

/**
 * User resolution seam (the data-model adapter lands in M8).
 * `findByEmail` backs credential providers; `findById` backs `requireAuth`.
 */
export interface UserStore {
  findById(id: string): Promise<User | null> | User | null;
  findByEmail(email: string): Promise<User | null> | User | null;
}

/** In-memory `UserStore` over a fixed list (dev/test default). */
export function createMemoryUserStore(initial: User[] = []): UserStore {
  const byId = new Map<string, User>(initial.map((user) => [user.id, user]));
  return {
    findById: (id: string): User | null => byId.get(id) ?? null,
    findByEmail: (email: string): User | null => {
      for (const user of byId.values()) {
        if (user.email === email) return user;
      }
      return null;
    },
  };
}
