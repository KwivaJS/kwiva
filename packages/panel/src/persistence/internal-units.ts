// Panel's internal persistence. These units are merged into the app's additive
// arrays by the boot seam and CLI when config.panel is enabled.
//
// Registration is lazy: importing `@kwivajs/panel/server` must not register a
// single model in an app where Panel is disabled. The models are created on the
// first access and cached thereafter (bindName is global).

import { auditModel, auditPruneJob } from "@kwivajs/audit";
import { defineJob } from "@kwivajs/jobs";
import { defineModel } from "@kwivajs/data";

import type { PanelConfig } from "../config";
import { prunePanelData } from "./prune";

type FieldsFactory = Parameters<typeof defineModel>[0];

/** Logical name of every Panel-owned table. */
export const PANEL_MODEL_KEYS = [
  "audit",
  "preferences",
  "views",
  "notifications",
  "actionRequests",
  "dashboards",
  "settings",
  "revisions",
  "comments",
  "attachments",
  "subscriptions",
  "shares",
  "imports",
  "exports",
] as const;

export type PanelModelKey = (typeof PANEL_MODEL_KEYS)[number];

/** Models merged only when their feature is enabled. */
const IMPORT_MODELS: ReadonlySet<PanelModelKey> = new Set([
  "imports",
  "exports",
]);

function internal(name: string, factory: FieldsFactory): object {
  return defineModel(factory, {
    name,
    routes: false,
    timestamps: true,
  });
}

export interface PanelInternalUnits {
  models: object[];
  jobs: object[];
  listeners: object[];
}

let cached: Record<PanelModelKey, object> | undefined;

function build(): Record<PanelModelKey, object> {
  return {
    // The audit table is owned by @kwivajs/audit (ADR-0142) and mounted here
    // until the framework boot seam wires `auditUnits()` independently.
    audit: auditModel(),
    ...accountModels(),
    ...contentModels(),
    ...opsModels(),
  };
}

/** Account and workspace-scoped Panel models. */
function accountModels() {
  return {
    preferences: internal("panel_preferences", (f) => ({
      tenantId: f.string().optional(),
      userId: f.string(),
      key: f.string(),
      value: f.json(),
    })),
    views: internal("panel_saved_views", (f) => ({
      tenantId: f.string().optional(),
      userId: f.string(),
      resource: f.string(),
      name: f.string(),
      query: f.json(),
    })),
    notifications: internal("panel_notifications", (f) => ({
      tenantId: f.string().optional(),
      userId: f.string(),
      kind: f.string(),
      title: f.string(),
      body: f.text().optional(),
      readAt: f.dateTime().optional(),
    })),
    actionRequests: internal("panel_action_requests", (f) => ({
      tenantId: f.string().optional(),
      action: f.string(),
      actor: f.string(),
      payload: f.json(),
      status: f.string(),
      result: f.json().optional(),
      idempotencyKey: f.string().optional(),
    })),
    dashboards: internal("panel_dashboards", (f) => ({
      tenantId: f.string().optional(),
      userId: f.string(),
      name: f.string(),
      layout: f.json(),
    })),
    settings: internal("panel_settings", (f) => ({
      tenantId: f.string().optional(),
      scope: f.string(),
      key: f.string(),
      value: f.json(),
    })),
  };
}

/** Resource content and collaboration models. */
function contentModels() {
  return {
    revisions: internal("panel_revisions", (f) => ({
      tenantId: f.string().optional(),
      resource: f.string(),
      resourceId: f.string(),
      author: f.string(),
      snapshot: f.json(),
    })),
    comments: internal("panel_comments", (f) => ({
      tenantId: f.string().optional(),
      resource: f.string(),
      resourceId: f.string(),
      author: f.string(),
      body: f.text(),
    })),
    attachments: internal("panel_attachments", (f) => ({
      tenantId: f.string().optional(),
      resource: f.string(),
      resourceId: f.string(),
      name: f.string(),
      path: f.string(),
      size: f.integer(),
    })),
    subscriptions: internal("panel_subscriptions", (f) => ({
      tenantId: f.string().optional(),
      resource: f.string(),
      resourceId: f.string(),
      userId: f.string(),
    })),
    shares: internal("panel_shares", (f) => ({
      tenantId: f.string().optional(),
      resource: f.string(),
      resourceId: f.string(),
      tokenHash: f.string(),
      expiresAt: f.dateTime().optional(),
      revokedAt: f.dateTime().optional(),
    })),
  };
}

/** Import/export job models. */
function opsModels() {
  return {
    imports: internal("panel_imports", (f) => ({
      tenantId: f.string().optional(),
      resource: f.string(),
      actor: f.string(),
      status: f.string(),
      rows: f.json().optional(),
      errors: f.json().optional(),
    })),
    exports: internal("panel_exports", (f) => ({
      tenantId: f.string().optional(),
      resource: f.string(),
      actor: f.string(),
      status: f.string(),
      path: f.string().optional(),
      tokenHash: f.string().optional(),
    })),
  };
}

/** Every Panel-owned model by logical key (created once, then cached). */
export function panelModels(): Record<PanelModelKey, object> {
  cached ??= build();
  return cached;
}

/** Models actually mounted for this config (imports only when enabled). */
export function panelModelsFor(
  config: PanelConfig
): Partial<Record<PanelModelKey, object>> {
  const enabled: Partial<Record<PanelModelKey, boolean>> = {
    imports: config.resources.import,
    exports: config.resources.export,
    comments: config.collaboration.comments,
    attachments: config.collaboration.attachments,
    subscriptions: config.collaboration.subscriptions,
    shares: config.collaboration.shares,
  };
  return Object.fromEntries(
    Object.entries(panelModels()).filter(
      ([key]) => enabled[key as PanelModelKey] !== false
    )
  ) as Partial<Record<PanelModelKey, object>>;
}

let pruneJob: object | undefined;

function pruneJobOf(): object {
  pruneJob ??= defineJob({
    handler: async () => {
      await prunePanelData();
    },
  });
  return pruneJob;
}

/** Additive units consumed by boot and CLI when Panel is enabled. */
export function panelInternalUnits(config: PanelConfig): PanelInternalUnits {
  return {
    models: Object.values(panelModelsFor(config)),
    jobs: [auditPruneJob(), pruneJobOf()],
    listeners: [],
  };
}
