import type { User } from "@kwiva/core";
import type { McpToolResult } from "@kwiva/mcp";

import type { HelpdeskUser } from "../../contracts";

// Tool handlers receive `{ input, session }` — there is no `ctx.services` on
// this API. Tenant identity is read from the session; service calls go through
// the optional app-context bridge when boot installed one.
export function workspaceOf(
  session: User | null | undefined
): string | undefined {
  const user = session as HelpdeskUser | null | undefined;
  return typeof user?.workspaceId === "string" ? user.workspaceId : undefined;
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
