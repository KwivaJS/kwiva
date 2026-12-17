// Panel stores: one collection per internal model with an in-memory fallback.
// Boot passes the mounted models; tests and memory-only apps get arrays.

import { hashShareToken } from "../collaboration";
import type { PreferenceStore } from "../preferences";
import {
  createDataCollection,
  createMemoryCollection,
  type PanelCollection,
  type PanelRow,
} from "./collection";
import type { PanelModelKey } from "./internal-units";

export interface PanelStores {
  collection(name: PanelModelKey): PanelCollection;
}

export interface CreatePanelStoresOptions {
  /** Mounted internal models by logical key; absent keys use memory. */
  readonly models?: Partial<Record<PanelModelKey, object>>;
  /** Optional in-memory seed, mainly for tests and galleries. */
  readonly seed?: Partial<Record<PanelModelKey, readonly PanelRow[]>>;
  /** Keys forced to the memory collection even when a model is mounted. */
  readonly memory?: readonly PanelModelKey[];
}

/** Build the store set once; collections are cached per key. */
export function createPanelStores(
  options: CreatePanelStoresOptions = {}
): PanelStores {
  const cache = new Map<PanelModelKey, PanelCollection>();
  const forcedMemory = new Set(options.memory ?? []);
  return {
    collection(name) {
      const existing = cache.get(name);
      if (existing !== undefined) return existing;
      const model = forcedMemory.has(name) ? undefined : options.models?.[name];
      const created =
        model === undefined
          ? createMemoryCollection(options.seed?.[name] ?? [])
          : createDataCollection(model);
      cache.set(name, created);
      return created;
    },
  };
}

/** Preferences persisted through a collection (memory or database). */
export function createCollectionPreferences(
  collection: PanelCollection
): PreferenceStore {
  return {
    async get(userId, key, scope) {
      const row = await collection.first({ ...scope, userId, key });
      return row?.["value"];
    },
    async set(userId, key, value, scope) {
      const row = await collection.first({ ...scope, userId, key });
      if (row === undefined) {
        await collection.add({ ...scope, userId, key, value });
      } else {
        await collection.patch(String(row["id"]), { value });
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Domain helpers over collections (no RPC wiring required to be useful)
// ---------------------------------------------------------------------------

export interface NotificationInput {
  readonly userId: string;
  readonly kind: string;
  readonly title: string;
  readonly body?: string;
  readonly tenantId?: string;
}

/** Persist one notification row; fanout channels are applied by the caller. */
export async function pushNotification(
  collection: PanelCollection,
  input: NotificationInput
): Promise<PanelRow> {
  return collection.add({
    ...(input.tenantId !== undefined ? { tenantId: input.tenantId } : {}),
    userId: input.userId,
    kind: input.kind,
    title: input.title,
    ...(input.body !== undefined ? { body: input.body } : {}),
  });
}

export interface ShareInput {
  readonly resource: string;
  readonly resourceId: string;
  readonly tenantId?: string;
  readonly expiresAt?: Date;
  readonly readOnly?: boolean;
}

/** Create a share: the raw token is returned once, only its hash persists. */
export async function createShare(
  collection: PanelCollection,
  input: ShareInput
): Promise<{ id: string; token: string; row: PanelRow }> {
  const token = crypto.randomUUID();
  const row = await collection.add({
    ...(input.tenantId !== undefined ? { tenantId: input.tenantId } : {}),
    resource: input.resource,
    resourceId: input.resourceId,
    tokenHash: await hashShareToken(token),
    readOnly: input.readOnly ?? true,
    ...(input.expiresAt !== undefined
      ? { expiresAt: input.expiresAt.toISOString() }
      : {}),
  });
  return { id: String(row["id"]), token, row };
}

/** Resolve a raw share token, rejecting revoked and expired links. */
export async function findActiveShare(
  collection: PanelCollection,
  token: string,
  now: Date = new Date()
): Promise<PanelRow | undefined> {
  const row = await collection.first({
    tokenHash: await hashShareToken(token),
  });
  if (row === undefined) return undefined;
  if (row["revokedAt"] !== undefined) return undefined;
  if (row["expiresAt"] !== undefined) {
    const expires = new Date(String(row["expiresAt"]));
    if (
      !Number.isNaN(expires.getTime()) &&
      expires.getTime() <= now.getTime()
    ) {
      return undefined;
    }
  }
  return row;
}

export async function revokeShare(
  collection: PanelCollection,
  id: string
): Promise<number> {
  return collection.patch(id, { revokedAt: new Date().toISOString() });
}

export interface SubscriptionInput {
  readonly resource: string;
  readonly resourceId: string;
  readonly userId: string;
  readonly tenantId?: string;
}

/** Subscribe once; repeated calls return the existing row. */
export async function subscribe(
  collection: PanelCollection,
  input: SubscriptionInput
): Promise<PanelRow> {
  const existing = await collection.first({ ...input });
  return existing ?? collection.add({ ...input });
}

export async function unsubscribe(
  collection: PanelCollection,
  input: SubscriptionInput
): Promise<number> {
  const existing = await collection.first({ ...input });
  return existing === undefined ? 0 : collection.remove(String(existing["id"]));
}

export interface RevisionInput {
  readonly resource: string;
  readonly resourceId: string;
  readonly author: string;
  readonly snapshot: unknown;
  readonly tenantId?: string;
}

export async function saveRevision(
  collection: PanelCollection,
  input: RevisionInput
): Promise<PanelRow> {
  return collection.add({ ...input });
}

export async function listRevisions(
  collection: PanelCollection,
  filter: { tenantId?: string; resource: string; resourceId: string }
): Promise<PanelRow[]> {
  return collection.list({
    ...filter,
    orderBy: "createdAt",
    direction: "desc",
  });
}

export interface DashboardInput {
  readonly userId: string;
  readonly name: string;
  readonly layout: unknown;
  readonly tenantId?: string;
}

/** Upsert a saved dashboard by (tenant, user, name). */
export async function saveDashboard(
  collection: PanelCollection,
  input: DashboardInput
): Promise<PanelRow> {
  const existing = await collection.first({
    ...(input.tenantId !== undefined ? { tenantId: input.tenantId } : {}),
    userId: input.userId,
    name: input.name,
  });
  if (existing === undefined) return collection.add({ ...input });
  await collection.patch(String(existing["id"]), { layout: input.layout });
  return { ...existing, layout: input.layout };
}

export async function listDashboards(
  collection: PanelCollection,
  filter: { tenantId?: string; userId: string }
): Promise<PanelRow[]> {
  return collection.list({
    ...filter,
    orderBy: "createdAt",
    direction: "desc",
  });
}

export interface SettingInput {
  readonly scope: string;
  readonly key: string;
  readonly value: unknown;
  readonly tenantId?: string;
}

/** Upsert one setting by (tenant, scope, key). */
export async function putSetting(
  collection: PanelCollection,
  input: SettingInput
): Promise<PanelRow> {
  const existing = await collection.first({
    ...(input.tenantId !== undefined ? { tenantId: input.tenantId } : {}),
    scope: input.scope,
    key: input.key,
  });
  if (existing === undefined) return collection.add({ ...input });
  await collection.patch(String(existing["id"]), { value: input.value });
  return { ...existing, value: input.value };
}

export async function getSetting(
  collection: PanelCollection,
  filter: { tenantId?: string; scope: string; key: string }
): Promise<PanelRow | undefined> {
  return collection.first({ ...filter });
}
