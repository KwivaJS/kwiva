import {
  currentAuth,
  currentContext,
  defineConfig,
  env,
  maybeLoadService,
} from "@kwivajs/core";

import { WorkspaceService } from "#/modules/workspace/services/workspace-service";

// `mcp` — owned by @kwivajs/mcp (McpConfig). HTTP transports require session or
// bearer auth; "none" is stdio-only. MCP_* overrides apply on top.
//
// The app mounts its own tools from `src/modules/desk/mcp/tools/`; generated
// model/controller tools stay off because they bypass the ticket services
// (and their tenant/event invariants).

/** Resolve the MCP caller and workspace tenant from the request. */
async function resolveMcpScope(
  request?: Request
): Promise<{ user: unknown; tenantId?: string }> {
  const user = currentAuth()?.user ?? null;
  const context = currentContext();
  if (user === null || request === undefined || context === undefined) {
    return { user, tenantId: undefined };
  }
  const url = new URL(request.url);
  const slug =
    request.headers.get("x-workspace") ??
    url.searchParams.get("workspace") ??
    undefined;
  if (slug === undefined) return { user, tenantId: undefined };
  const workspaces = maybeLoadService(WorkspaceService, context);
  if (workspaces === undefined) return { user, tenantId: undefined };
  const resolved = await workspaces.resolveForUser(user.id, slug);
  return { user, tenantId: resolved?.workspace.id };
}

export default defineConfig({
  /** Mount the MCP HTTP route at boot. */
  enabled: env("MCP_ENABLED", true),
  /** Route path (must start with "/"). */
  route: env("MCP_ROUTE", "/mcp"),
  /** "streamable" HTTP or "stdio". */
  transport: env("MCP_TRANSPORT", "streamable"),
  /** "session" | "bearer" for HTTP; "none" only with stdio. */
  auth: env("MCP_AUTH", "session"),
  /** Models exposed as generated MCP tools (empty: custom tools only). */
  models: [],
  /** Controllers whose auto-routes become tools (empty: custom tools only). */
  controllers: [],
  /** Refuse write tools when true (custom tools declare their own writes). */
  readOnly: env("MCP_READ_ONLY", false),
  /** Scope labels advertised to clients; enforcement is per-tool ability. */
  scopes: ["tickets.read", "tickets.assign", "tickets.update"],
  /** Require a resolved tenant for every tool call. */
  requireTenant: env("MCP_REQUIRE_TENANT", true),
  /**
   * Response shaping: "auto" (default) streams only when needed, "sse"
   * always streams, "json" drops mid-call notifications.
   */
  responseMode: env("MCP_RESPONSE_MODE", "auto"),
  /** Caller/tenant scope resolver (defineApp `mcp.resolveScope` wins). */
  resolveScope: resolveMcpScope,
});
