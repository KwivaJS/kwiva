// Page-side service access (type-only).
//
// Pages live in the browser bundle, so a runtime import of an app service would
// drag `@kwiva/data` (PGLite / bun:sql) into the client. `load` runs on the
// server, where boot already instantiated services into the request context;
// this module only names their wire types and reads the bag by key.

import type { PageLoadContext } from "@kwiva/ui";

import type {
  ActivityServiceApi,
  ActivityView,
  AttachmentServiceApi,
  AttachmentView,
  CommentView,
  CreateTicketInput,
  DeskSummary,
  HelpdeskServices,
  HelpdeskUser,
  RegisterWorkspaceInput,
  Role,
  SearchHitView,
  TicketFilters,
  TicketPriority,
  TicketServiceApi,
  TicketStatus,
  TicketView,
  WorkspaceServiceApi,
  WorkspaceView,
} from "../../app/contracts";

export type {
  ActivityServiceApi,
  ActivityView,
  AttachmentServiceApi,
  AttachmentView,
  CommentView,
  CreateTicketInput,
  DeskSummary,
  HelpdeskServices,
  HelpdeskUser,
  RegisterWorkspaceInput,
  Role,
  SearchHitView,
  TicketFilters,
  TicketPriority,
  TicketServiceApi,
  TicketStatus,
  TicketView,
  WorkspaceServiceApi,
  WorkspaceView,
};

/**
 * Read the boot-instantiated service bag. `HttpContext` embeds the app kernel
 * as `ctx.context`, so `ctx.context.services` is the request-visible
 * `ctx.services` bag described by `HelpdeskServices`.
 */
export function services(ctx: PageLoadContext): HelpdeskServices | undefined {
  const bag: unknown = ctx.context.services;
  if (bag === undefined || bag === null || typeof bag !== "object") {
    return undefined;
  }
  const candidate = bag as Partial<HelpdeskServices>;
  if (
    candidate.TicketService === undefined ||
    candidate.WorkspaceService === undefined ||
    candidate.ActivityService === undefined ||
    candidate.AttachmentService === undefined
  ) {
    return undefined;
  }
  return candidate as HelpdeskServices;
}

/** Look up one service by const name (undefined when not boot-instantiated). */
export function serviceOf<T>(
  ctx: PageLoadContext,
  name: keyof HelpdeskServices
): T | undefined {
  return ctx.context.services[name] as T | undefined;
}

/** Current user id, or null for an anonymous request. */
export function userIdOf(ctx: PageLoadContext): string | null {
  return ctx.user?.id ?? null;
}
