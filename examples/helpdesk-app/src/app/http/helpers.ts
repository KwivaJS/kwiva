import { KwivaError, type User } from "@kwiva/core";

import type { HelpdeskServices } from "../contracts";

/** Resolve the app's instantiated services from any request context. */
export function servicesOf(ctx: {
  context: { services: Record<string, unknown> };
}): HelpdeskServices {
  return ctx.context.services as unknown as HelpdeskServices;
}

/** Workspace id installed by `ResolveWorkspaceMiddleware`. */
export function requireWorkspaceId(ctx: object): string {
  const id = (ctx as { workspaceId?: string }).workspaceId;
  if (id === undefined || id === "") {
    throw new KwivaError("VALIDATION", "workspace is required", {
      fields: { workspace: ["required"] },
    });
  }
  return id;
}

/** Non-null user for handlers behind auth middleware. */
export function requireUser(ctx: { user: User | null }): User {
  if (ctx.user === null) {
    throw new KwivaError("UNAUTHORIZED", "Authentication required");
  }
  return ctx.user;
}

/** Typed validation failure with the framework's `error.fields` envelope. */
export function validationError(
  fields: Record<string, unknown>,
  message = "Validation failed"
): never {
  throw new KwivaError("VALIDATION", message, { fields });
}

/** Parse an optional numeric query value without accepting NaN. */
export function numeric(value: unknown): number | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : undefined;
}
