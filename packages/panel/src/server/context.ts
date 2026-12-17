// Per-boot Panel runtime context. State is process-local and replaced at boot.

import {
  initAudit,
  validateAuditConfig,
  type AuditConfig,
  type AuditEvent,
  type AuditLog,
} from "@kwivajs/audit";

import type { PanelConfig } from "../config";
import { createActionRunner, type ActionResult } from "../actions";
import type { PreferenceStore } from "../preferences";
import { runMetric, type MetricRequest } from "../dashboards";
import {
  createNotificationService,
  type NotificationChannel,
  type NotificationService,
} from "../notifications";
import { searchPanel, type SearchEntry } from "../search";
import {
  auditOps,
  availableOps,
  createOpsSource,
  healthOps,
  settingsOps,
  type PanelOpsSource,
} from "../ops";
import {
  createCollectionPreferences,
  createPanelStores,
  type PanelStores,
} from "../persistence";
import { setPanelPersistence } from "../persistence/runtime";

export interface PanelContext {
  readonly config: PanelConfig;
  readonly stores: PanelStores;
  readonly audit: AuditLog;
  readonly preferences: PreferenceStore;
  readonly notifications: NotificationService;
  readonly actions: ReturnType<typeof createActionRunner>;
  readonly metrics: (request: MetricRequest) => number;
  readonly search: (
    entries: readonly SearchEntry[],
    term: string
  ) => ReturnType<typeof searchPanel>;
  readonly ops: typeof availableOps;
  readonly opsSource: PanelOpsSource;
}

export interface PanelBootOptions {
  readonly config: PanelConfig;
  readonly actionHandlers?: Readonly<
    Record<string, (input: unknown) => unknown>
  >;
  readonly can?: (ability: string, actor: string) => boolean;
  /** Mounted internal models; absent means memory-backed stores. */
  readonly stores?: PanelStores;
  /** App-supplied notification channel adapters. */
  readonly notificationChannels?: Readonly<Record<string, NotificationChannel>>;
  /** Framework audit overrides (defaults merge Panel's audit/retention keys). */
  readonly audit?: Partial<AuditConfig>;
}

export function buildPanelContext(options: PanelBootOptions): PanelContext {
  const { config } = options;
  const stores = options.stores ?? createPanelStores();
  setPanelPersistence({ stores, config });
  const audit = initAudit({
    store: stores.collection("audit"),
    config: validateAuditConfig({
      enabled: config.audit.enabled,
      redactKeys: config.audit.redact,
      retentionDays: config.retention.auditDays,
      ...options.audit,
    }),
  }).log;
  return {
    config,
    stores,
    audit,
    preferences: createCollectionPreferences(stores.collection("preferences")),
    notifications: createNotificationService({
      store: stores.collection("notifications"),
      digest: config.notifications.digest,
      ...(options.notificationChannels !== undefined
        ? { channels: options.notificationChannels }
        : {}),
    }),
    actions: createActionRunner(options.actionHandlers ?? {}, options.can),
    metrics: runMetric,
    search: (entries, term) => searchPanel(entries, term, config.search.limit),
    ops: availableOps,
    opsSource: createOpsSource({
      audit: auditOps(audit),
      settings: settingsOps({ panel: config }),
      health: healthOps(async () => {
        try {
          await audit.query({ limit: 1 });
          return { store: true };
        } catch {
          return { store: false };
        }
      }),
    }),
  };
}

let current: PanelContext | undefined;

export function setPanelContext(context: PanelContext): void {
  current = context;
}

export function getPanelContext(): PanelContext | undefined {
  return current;
}

export type { ActionResult, AuditEvent };
