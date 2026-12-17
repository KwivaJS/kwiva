import { definePolicy } from "@kwivajs/auth";
import type { User } from "@kwivajs/core";

/** Structural resource the ticket rules read (a Ticket view satisfies it). */
export interface TicketResource {
  readonly workspaceId?: string;
  readonly requesterId?: string;
  readonly assigneeId?: string | null;
  readonly status?: string;
}

type MaybeUser = User | null | undefined;

const signedIn = (user: MaybeUser): boolean =>
  user != null && typeof user.id === "string" && user.id !== "";

const related = (user: MaybeUser, ticket?: TicketResource): boolean =>
  signedIn(user) &&
  ticket !== undefined &&
  (ticket.requesterId === user?.id || ticket.assigneeId === user?.id);

/**
 * TicketPolicy — abilities `tickets.<action>`.
 *
 * Deny by default: an anonymous caller, an unknown action, and a throwing rule
 * all resolve to false. A resource-less check (the HTTP route `permission`
 * seam passes no resource) is a coarse signed-in gate; workspace membership
 * is established by `ResolveWorkspaceMiddleware` and ticket-level ownership
 * is checked by `authorize("tickets.update", ticket)` in the handlers.
 */
export const TicketPolicy = definePolicy<TicketResource>({
  list: (user) => signedIn(user),
  read: (user) => signedIn(user),
  create: (user) => signedIn(user),
  update: (user, ticket) =>
    signedIn(user) && (ticket === undefined || related(user, ticket)),
  delete: (user, ticket) =>
    signedIn(user) && (ticket === undefined || related(user, ticket)),
  assign: (user, ticket) =>
    signedIn(user) && (ticket === undefined || related(user, ticket)),
  comment: (user) => signedIn(user),
});
