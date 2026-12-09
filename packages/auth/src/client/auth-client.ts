// Generated-client seam: one Kwiva wrapper over the Better Auth React client.
//
// App code imports this (or the generated `client/auth.ts`) and never imports
// `better-auth`. Server and client plugin descriptors are paired by kind.

import { createAuthClient } from "better-auth/react";

import type { AuthPluginKind } from "../config/auth-config";
import { clientPluginFor } from "../plugins/client-plugins";
import { useCan } from "./use-can";
import { useClientSession, type UseSessionResult } from "./use-session";

export interface KwivaAuthClientOptions {
  baseURL?: string;
  plugins?: AuthPluginKind[];
}

/** A Kwiva auth client: the BA client plus Kwiva-owned hooks. */
export interface KwivaAuthClient {
  useSession(): UseSessionResult;
  useCan(ability: string): boolean;
  /** The underlying BA React client (advanced usage inside @kwiva/* only). */
  readonly client: ReturnType<typeof createAuthClient>;
}

/** Create the Kwiva auth client backed by the Better Auth React client. */
export function createKwivaAuthClient(
  options: KwivaAuthClientOptions = {}
): KwivaAuthClient {
  const plugins = (options.plugins ?? [])
    .map((kind) => clientPluginFor(kind, undefined))
    .filter(
      (plugin): plugin is NonNullable<typeof plugin> => plugin !== undefined
    );
  const client = createAuthClient({
    ...(options.baseURL !== undefined ? { baseURL: options.baseURL } : {}),
    ...(plugins.length > 0 ? { plugins: plugins as never[] } : {}),
  });
  return {
    client,
    useSession: () => useClientSession(client),
    useCan: (ability: string) => useCan(ability),
  };
}
