import { definePolicy } from "@kwivajs/auth";
import type { User } from "@kwivajs/core";

/** Structural resource the workspace rules read. */
export interface WorkspaceResource {
  readonly id?: string;
  readonly slug?: string;
  readonly ownerId?: string;
  readonly settings?: Record<string, unknown>;
}

type MaybeUser = User | null | undefined;

const signedIn = (user: MaybeUser): boolean =>
  user != null && typeof user.id === "string" && user.id !== "";

const owns = (user: MaybeUser, workspace?: WorkspaceResource): boolean =>
  signedIn(user) && workspace !== undefined && workspace.ownerId === user?.id;

/**
 * WorkspacePolicy — abilities `workspaces.<action>` / `workspace.<action>`
 * (plural-tolerant resolution in @kwivajs/auth).
 *
 * Resource-less checks are coarse signed-in gates; `authorize` with a workspace
 * resource narrows update/manageMembers to its owner. Membership itself is a
 * synchronous DB check in `ResolveWorkspaceMiddleware`, since roles live in the
 * Membership model and policies must stay pure.
 */
export const WorkspacePolicy = definePolicy<WorkspaceResource>({
  read: (user) => signedIn(user),
  create: (user) => signedIn(user),
  update: (user, workspace) =>
    signedIn(user) && (workspace === undefined || owns(user, workspace)),
  manageMembers: (user, workspace) =>
    signedIn(user) && (workspace === undefined || owns(user, workspace)),
});
