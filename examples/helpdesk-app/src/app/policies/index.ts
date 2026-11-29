import type { Policy } from "@kwiva/auth";

import { TicketPolicy } from "./ticket-policy";
import { WorkspacePolicy } from "./workspace-policy";

export { TicketPolicy } from "./ticket-policy";
export type { TicketResource } from "./ticket-policy";
export { WorkspacePolicy } from "./workspace-policy";
export type { WorkspaceResource } from "./workspace-policy";
export { OwnerGate, AgentGate, ViewerGate } from "./workspace-role";
export type { RoleResource } from "./workspace-role";

const asPolicy = (policy: object): Policy<never> =>
  policy as unknown as Policy<never>;

/**
 * Plain `{ segment: policy }` map for `createAuthRuntime({ policies })`.
 * Keys are lowercase singular segments; @kwiva/auth resolves plural-tolerant
 * abilities (`tickets.list` finds `ticket`). `registerPolicies` iterates the
 * record, so it must not be a `PolicyRegistry` instance here.
 */
export const policyRegistry: Record<string, Policy<never>> = {
  ticket: asPolicy(TicketPolicy),
  workspace: asPolicy(WorkspacePolicy),
};
