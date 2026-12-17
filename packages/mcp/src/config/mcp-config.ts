// MCP config section (ADR-0021 D2) — plain configuration, not a factory
// (engineering standard rule 6). `auth: "none"` is valid only for stdio.

import { KwivaError } from "@kwivajs/core";

export interface McpConfig {
  enabled?: boolean;
  route?: string;
  transport?: "streamable" | "stdio";
  auth?: "session" | "bearer" | "none";
  models?: string[];
  controllers?: string[];
  readOnly?: boolean;
  scopes?: string[];
  /** Refuse calls without a resolved tenant (multi-tenant apps). */
  requireTenant?: boolean;
}

/** Fully resolved config consumed by the server/transport layer. */
export interface ValidatedMcpConfig {
  enabled: boolean;
  route: string;
  transport: "streamable" | "stdio";
  auth: "session" | "bearer" | "none";
  models: string[];
  controllers: string[];
  readOnly: boolean;
  scopes: string[];
  requireTenant: boolean;
}

/** Defaults applied before validation. */
export const DEFAULT_MCP_CONFIG: ValidatedMcpConfig = {
  enabled: false,
  route: "/mcp",
  transport: "streamable",
  auth: "session",
  models: [],
  controllers: [],
  readOnly: false,
  scopes: [],
  requireTenant: false,
};

/**
 * Resolve and validate an MCP config section.
 *
 * Throws `KwivaError("BAD_REQUEST")` when `auth: "none"` is paired with the
 * streamable HTTP transport — unauthenticated HTTP is never allowed (ADR D2).
 */
export function validateMcpConfig(config: McpConfig = {}): ValidatedMcpConfig {
  const transport = config.transport ?? DEFAULT_MCP_CONFIG.transport;
  const auth = config.auth ?? (transport === "stdio" ? "none" : "session");
  if (transport === "streamable" && auth === "none") {
    throw new KwivaError(
      "BAD_REQUEST",
      'mcp.auth "none" is not allowed for the streamable HTTP transport; use transport "stdio" or enable session/bearer auth'
    );
  }
  const route = config.route ?? DEFAULT_MCP_CONFIG.route;
  if (!route.startsWith("/")) {
    throw new KwivaError("BAD_REQUEST", 'mcp.route must start with "/"');
  }
  return {
    enabled: config.enabled ?? DEFAULT_MCP_CONFIG.enabled,
    route,
    transport,
    auth,
    models: [...(config.models ?? [])],
    controllers: [...(config.controllers ?? [])],
    readOnly: config.readOnly ?? DEFAULT_MCP_CONFIG.readOnly,
    scopes: [...(config.scopes ?? [])],
    requireTenant: config.requireTenant ?? DEFAULT_MCP_CONFIG.requireTenant,
  };
}
