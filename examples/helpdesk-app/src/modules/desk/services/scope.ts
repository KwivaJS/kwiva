import { currentTenant, getCache, runWithTenant } from "@kwivajs/core";

/** Re-enter the ambient tenant scope for every tenant-owned data operation. */
export function inTenant<T>(workspaceId: string, fn: () => T): T {
  return runWithTenant({ tenantId: workspaceId }, fn);
}

/** Scope inherited from middleware, used to constrain id-only reads. */
export function tenantIdOf(): string | undefined {
  return currentTenant()?.tenantId;
}

/** Cache tag shared by summary/list invalidation on ticket mutations. */
export const ticketTag = (workspaceId: string): string =>
  `tickets:${workspaceId}`;

/** Drop the cached desk summary after a ticket mutation. */
export async function invalidateTickets(workspaceId: string): Promise<void> {
  await getCache().invalidateTags([ticketTag(workspaceId)]);
}
