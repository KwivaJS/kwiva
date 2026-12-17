import { defineGate } from "@kwivajs/auth";
import type { User } from "@kwivajs/core";

/** The resource shape the gate reads. */
export interface OwnedResource {
  ownerId: string;
}

// OwnerGate — a one-off composable check (no policy file needed). Gates
// receive the user possibly absent (`User | null | undefined`), so the
// null check is part of the contract; `authorizeGate(OwnerGate, user, todo)`
// throws `ForbiddenError` (= 403 through the pipeline) when it fails.
export const OwnerGate = defineGate<OwnedResource>(
  (user: User | null | undefined, resource) =>
    user != null && resource != null && resource.ownerId === user.id
);
