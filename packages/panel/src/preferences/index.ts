// Per-user panel preferences. The default store is in-memory; boot swaps in a
// database-backed collection store when Panel's internal models are mounted.

import type { PanelScope } from "../scope";

export interface PreferenceStore {
  get(userId: string, key: string, scope?: PanelScope): Promise<unknown>;
  set(
    userId: string,
    key: string,
    value: unknown,
    scope?: PanelScope
  ): Promise<void>;
}

export function createMemoryPreferences(): PreferenceStore {
  const values = new Map<string, unknown>();
  const slot = (userId: string, name: string, scope?: PanelScope) =>
    `${scope?.tenantId ?? ""}:${userId}:${name}`;
  return {
    async get(userId, name, scope) {
      return values.get(slot(userId, name, scope));
    },
    async set(userId, name, value, scope) {
      values.set(slot(userId, name, scope), value);
    },
  };
}
