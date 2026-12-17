// PanelManifest v1 — frozen additive-only, deterministic, data-only contract.

export const PANEL_MANIFEST_VERSION = 1 as const;

export interface PanelNavDescriptor {
  readonly label: string;
  readonly href: string;
  readonly icon?: string;
  readonly group?: string;
  readonly ability?: string;
  readonly children?: readonly PanelNavDescriptor[];
}

export interface PanelDashboardDescriptor {
  readonly key: string;
  readonly label: string;
  readonly widgets: readonly string[];
}

/** Additive field detail for generated forms (kind comes from the model IR). */
export interface PanelModelFieldDescriptor {
  readonly name: string;
  readonly kind: string;
  readonly nullable: boolean;
  readonly primaryKey: boolean;
  readonly hasDefault: boolean;
  readonly enumValues?: readonly string[];
}

export interface PanelModelDescriptor {
  readonly name: string;
  readonly table: string;
  readonly permission?: string;
  readonly tenantField?: string;
  /** Nav group, derived from `generated.models.groupBy`. */
  readonly group?: string;
  readonly fields: readonly string[];
  readonly relations: readonly string[];
  /** Additive (v1 optional): form rendering metadata, never credentials. */
  readonly fieldDetails?: readonly PanelModelFieldDescriptor[];
}

export interface PanelManifest {
  readonly schemaVersion: typeof PANEL_MANIFEST_VERSION;
  readonly mode: "generated" | "curated" | "hybrid";
  readonly panels: readonly Record<string, unknown>[];
  readonly models: readonly PanelModelDescriptor[];
  readonly resources: readonly Record<string, unknown>[];
  readonly relationManagers: readonly Record<string, unknown>[];
  readonly pages: readonly Record<string, unknown>[];
  readonly widgets: readonly Record<string, unknown>[];
  readonly actions: readonly Record<string, unknown>[];
  readonly fields: readonly Record<string, unknown>[];
  readonly filters: readonly Record<string, unknown>[];
  readonly lenses: readonly Record<string, unknown>[];
  readonly metrics: readonly Record<string, unknown>[];
  readonly notifications: readonly Record<string, unknown>[];
  readonly tools: readonly Record<string, unknown>[];
  readonly views: readonly Record<string, unknown>[];
  readonly charts: readonly Record<string, unknown>[];
  readonly stats: readonly Record<string, unknown>[];
  readonly imports: readonly Record<string, unknown>[];
  readonly exports: readonly Record<string, unknown>[];
  readonly commands: readonly Record<string, unknown>[];
  readonly dashboards: readonly PanelDashboardDescriptor[];
  readonly navigation: readonly PanelNavDescriptor[];
}
