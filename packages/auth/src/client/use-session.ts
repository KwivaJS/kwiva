// useSession — client-side session hook.
//
// Two adapters share the Kwiva return shape `{ session, user, isLoading,
// refresh }`:
// - `useSession(endpoint)` fetches the mounted Better Auth session endpoint
//   (`/api/auth/get-session` by default) with cookies included;
// - `useClientSession(client)` delegates to a Better Auth React client's
//   `useSession` and maps its `{ data, isPending, refetch }` result.
//
// `react` is a peer-only dependency here (never bundled by the framework).

import { useCallback, useEffect, useState } from "react";

import type { Session, User } from "@kwivajs/core";

/** Wire shape of the session endpoint (BA and the Kwiva controller agree). */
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

/** Structural BA React client surface `useClientSession` needs. */
export interface SessionClient {
  useSession(): {
    data?: { user?: unknown; session?: unknown } | null;
    isPending?: boolean;
    isRefetching?: boolean;
    error?: unknown;
    refetch?: () => Promise<void> | void;
  };
}

/**
 * Read the current session from the mounted auth endpoint. Fetches once on
 * mount; non-OK responses and network failures resolve to signed-out.
 */
export function useSession(
  endpoint = "/api/auth/get-session"
): UseSessionResult {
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

/** Adapt a Better Auth React client's `useSession` to the Kwiva shape. */
export function useClientSession(client: SessionClient): UseSessionResult {
  const result = client.useSession();
  const rawSession = result.data?.session;
  const session =
    rawSession !== null && typeof rawSession === "object"
      ? toKwivaSession(rawSession as Record<string, unknown>)
      : null;
  return {
    session,
    user: (result.data?.user as User | null | undefined) ?? null,
    isLoading: result.isPending === true,
    refresh: async (): Promise<void> => {
      await result.refetch?.();
    },
  };
}

function toKwivaSession(raw: Record<string, unknown>): Session {
  const expiresAt = raw["expiresAt"];
  return {
    ...raw,
    id: typeof raw["id"] === "string" ? raw["id"] : "",
    userId: typeof raw["userId"] === "string" ? raw["userId"] : "",
    expiresAt:
      expiresAt instanceof Date
        ? expiresAt.getTime()
        : typeof expiresAt === "number"
          ? expiresAt
          : Date.now(),
  };
}
