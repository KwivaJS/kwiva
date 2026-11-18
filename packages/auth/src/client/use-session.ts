// useSession — client-side session hook (M5).
//
// Hand-rolled fetch against the session endpoint (`GET /session` from
// session-controller); never imports `@tanstack/*` — the query cache stays
// sealed inside `@kwiva/client`. `react` is a peer-only dependency here
// (never bundled by the framework).

import { useCallback, useEffect, useState } from "react";

import type { Session, User } from "@kwiva/core";

/** Wire shape of the session endpoint (`GET /session`). */
export interface SessionResponse {
  user: User | null;
  session: Session | null;
}

export interface UseSessionResult {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  refresh: () => Promise<void>;
}

/**
 * Read the current session (`{ session, user, isLoading, refresh }`).
 * Fetches once on mount (`credentials: "include"`); non-OK responses and
 * network failures resolve to signed-out (null session/user).
 */
export function useSession(endpoint = "/session"): UseSessionResult {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refresh = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    try {
      const response = await fetch(endpoint, {
        credentials: "include",
        headers: { accept: "application/json" },
      });
      if (!response.ok) {
        setSession(null);
        setUser(null);
        return;
      }
      const data = (await response.json()) as Partial<SessionResponse>;
      setSession(data.session ?? null);
      setUser(data.user ?? null);
    } catch {
      setSession(null);
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { session, user, isLoading, refresh };
}
