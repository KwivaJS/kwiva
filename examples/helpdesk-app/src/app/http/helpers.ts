import { KwivaError, type User } from "@kwivajs/core";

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
