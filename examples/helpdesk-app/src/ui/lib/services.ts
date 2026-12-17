// Page-side service access (type-only).
//
// Pages live in the browser bundle, so a runtime import of an app service
// would drag `@kwivajs/data` (PGLite / bun:sql) into the client. `load` runs on
// the server, where boot already instantiated services into the request
// context; this module only types them from the factories
// (`ServiceApi<typeof Factory>`) and reads the bag by key. The single cast
// lives inside `pageService`. No `*ServiceApi` / `HelpdeskServices`.

import type { ServiceApi, ServiceFactory } from "@kwivajs/core";
import type { PageLoadContext } from "@kwivajs/ui";

import type {
  ActivityView,
  AttachmentView,
  CommentView,
  CreateTicketInput,
  DeskSummary,
  RegisterWorkspaceInput,
  Role,
  SearchHitView,
  TicketFilters,
  TicketPriority,
  TicketStatus,
  TicketView,
  WorkspaceView,
} from "#/app/contracts";
import type { TicketService } from "#/modules/desk/services/ticket-service";
import type { WorkspaceService } from "#/modules/workspace/services/workspace-service";

export type {
  ActivityView,
  AttachmentView,
  CommentView,
  CreateTicketInput,
  DeskSummary,
  RegisterWorkspaceInput,
  Role,
  SearchHitView,
  TicketFilters,
  TicketPriority,
  TicketStatus,
  TicketView,
  WorkspaceView,
};

/** Look up one service by const name (undefined when not boot-instantiated). */
export function pageService<F extends ServiceFactory>(
  ctx: PageLoadContext,
  name: string
): ServiceApi<F> | undefined {
  const bag = ctx.context.services as Record<string, unknown>;
  return bag[name] as ServiceApi<F> | undefined;
}

/** TicketService shorthand (type-only factory import keeps data out of the browser). */
export function ticketService(
  ctx: PageLoadContext
): ServiceApi<typeof TicketService> | undefined {
  return pageService<typeof TicketService>(ctx, "desk.TicketService");
}

/** WorkspaceService shorthand. */
export function workspaceService(
  ctx: PageLoadContext
): ServiceApi<typeof WorkspaceService> | undefined {
  return pageService<typeof WorkspaceService>(
    ctx,
    "workspace.WorkspaceService"
  );
}

/** Current user id, or null for an anonymous request. */
export function userIdOf(ctx: PageLoadContext): string | null {
  return ctx.user?.id ?? null;
}
