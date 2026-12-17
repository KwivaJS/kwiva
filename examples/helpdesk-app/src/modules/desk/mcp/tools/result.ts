import {
  currentTenant,
  KwivaError,
  loadService,
  type ServiceApi,
} from "@kwivajs/core";
import type { McpToolResult } from "@kwivajs/mcp";

import { appContext } from "#/app/context";
import { TicketService } from "#/modules/desk/services/ticket-service";

/**
 * Tool handlers receive `{ input, session }` with no `ctx.services`, but the
 * MCP envelope re-enters the request's auth and tenant scopes. The app-context
 * bridge lets a tool resolve the boot-instantiated service by factory identity.
 */
export function toolTicketService(): ServiceApi<typeof TicketService> {
  const app = appContext();
  if (app === undefined) {
    throw new KwivaError(
      "INTERNAL",
      "MCP tool ran without a booted app context"
    );
  }
  return loadService(TicketService, app);
}

/** The tenant the MCP envelope established for this call. */
export function toolTenantId(): string {
  const id = currentTenant()?.tenantId;
  if (id === undefined || id === "") {
    throw new KwivaError("FORBIDDEN", "Tenant scope is required");
  }
  return id;
}

export function toolResult(
  data: Record<string, unknown>,
  text?: string
): McpToolResult {
  return {
    content: [{ type: "text", text: text ?? JSON.stringify(data) }],
    structuredContent: data,
  };
}
