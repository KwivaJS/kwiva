// Tenant-in-input convention.
//
// The workflow engine has no tenant metadata field, so tenant-scoped
// workflows carry `tenantId` in their input. These helpers read that
// convention and can merge a tenant from an event envelope when building
// trigger input.
//
// This is visibility/routing data, not authorization: consumers must still
// authorize access to tenant resources.

/** Read `tenantId` from a workflow input record. */
export function tenantOf(input: unknown): string | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  const tenantId = (input as { tenantId?: unknown }).tenantId;
  return typeof tenantId === "string" && tenantId.length > 0
    ? tenantId
    : undefined;
}

/** Read `metadata.tenantId` from an event envelope. */
export function envelopeTenant(envelope: unknown): string | undefined {
  if (typeof envelope !== "object" || envelope === null) return undefined;
  const metadata = (envelope as { metadata?: unknown }).metadata;
  if (typeof metadata !== "object" || metadata === null) return undefined;
  const tenantId = (metadata as { tenantId?: unknown }).tenantId;
  return typeof tenantId === "string" && tenantId.length > 0
    ? tenantId
    : undefined;
}

/**
 * Merge a tenant into trigger input: an explicit `input.tenantId` wins, then
 * the envelope's tenant. Returns the input unchanged when neither exists.
 */
export function tenantInput<T extends Record<string, unknown>>(
  input: T,
  envelope?: unknown
): T & { tenantId?: string } {
  const resolved = tenantOf(input) ?? envelopeTenant(envelope);
  return resolved === undefined ? input : { ...input, tenantId: resolved };
}
