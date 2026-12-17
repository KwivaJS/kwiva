// The 18 app-facing Panel factories (ADR-0009, ADR-0069). Each returns a
// frozen, data-only descriptor tagged for discovery. Const names are identity.

import { tagDescriptor, type PanelDescriptorBase } from "../core/unit";

export interface PanelFactoryOptions {
  readonly label: string;
  readonly ability?: string;
  readonly icon?: string;
  readonly navigation?: { group?: string; order?: number; icon?: string };
}

export interface PanelOptions extends PanelFactoryOptions {
  readonly route?: string;
  readonly guard?: string;
  readonly theme?: Record<string, unknown>;
}

export interface PanelResourceOptions extends PanelFactoryOptions {
  readonly model: unknown;
  readonly slug?: string;
  readonly list?: {
    readonly columns?: readonly string[];
    readonly filters?: readonly string[];
    readonly defaultView?: string;
    readonly views?: readonly string[];
  };
  readonly actions?: readonly unknown[];
  readonly relations?: Record<string, { inlineCreate?: boolean }>;
  readonly screens?: Record<string, unknown>;
  readonly scope?: (query: unknown, ctx: unknown) => unknown;
  readonly authorizeRow?: (row: unknown, ctx: unknown) => boolean;
  /** Per-field read/write abilities enforced by the REST field policy. */
  readonly fields?: Readonly<
    Record<string, { readonly read?: string; readonly write?: string }>
  >;
}

export interface PanelRelationManagerOptions extends PanelFactoryOptions {
  readonly relationship: string;
  readonly columns?: readonly string[];
  readonly inlineCreate?: boolean;
}

export interface PanelPageOptions extends PanelFactoryOptions {
  readonly component: unknown;
  readonly override?: string;
  readonly path?: string;
}

export interface PanelWidgetOptions extends PanelFactoryOptions {
  readonly component?: unknown;
  readonly metric?: unknown;
  readonly dashboard?: string;
  readonly span?: number;
}

export interface PanelActionOptions extends PanelFactoryOptions {
  readonly handler?: (input: unknown) => unknown;
  readonly route?: string;
  readonly scope?: "row" | "bulk" | "global" | "header";
  readonly queued?: boolean;
  readonly confirm?: string;
  readonly undo?: boolean;
}

export interface PanelFieldOptions extends PanelFactoryOptions {
  readonly fieldKind: string;
  readonly renderer?: unknown;
  readonly cellRenderer?: unknown;
  readonly validator?: unknown;
  readonly filter?: unknown;
}

export interface PanelFilterOptions extends PanelFactoryOptions {
  readonly field: string;
  readonly filterKind?: string;
  readonly options?: readonly unknown[];
}

export interface PanelLensOptions extends PanelFactoryOptions {
  readonly query: Record<string, unknown>;
  readonly filters?: readonly string[];
  readonly sorts?: readonly string[];
}

export interface PanelMetricOptions extends PanelFactoryOptions {
  readonly aggregation: {
    readonly type:
      "count" | "sum" | "avg" | "min" | "max" | "ratio" | "distinct";
    readonly field?: string;
  };
  readonly range?: string;
  readonly cache?: number;
}

export interface PanelNotificationOptions extends PanelFactoryOptions {
  readonly channels: readonly string[];
  readonly template?: string;
}

export interface PanelToolOptions extends PanelFactoryOptions {
  readonly component?: unknown;
  readonly route?: string;
  readonly order?: number;
}

export interface PanelViewOptions extends PanelFactoryOptions {
  readonly view: "table" | "board" | "timeline" | "gallery" | "split";
  readonly columns?: readonly string[];
  readonly groupBy?: string;
  readonly coverField?: string;
}

export interface PanelChartOptions extends PanelFactoryOptions {
  readonly metric: unknown;
  readonly type: string;
  readonly span?: number;
}

export interface PanelStatOptions extends PanelFactoryOptions {
  readonly metric: unknown;
  readonly format?: string;
  readonly trend?: boolean;
}

export interface PanelImportOptions extends PanelFactoryOptions {
  readonly resource: unknown;
  readonly columns?: readonly string[];
  readonly chunkSize?: number;
}

export interface PanelExportOptions extends PanelFactoryOptions {
  readonly resource: unknown;
  readonly columns?: readonly string[];
  readonly format?: "csv" | "json";
  readonly disk?: string;
}

export interface PanelCommandOptions extends PanelFactoryOptions {
  readonly run?: (ctx: unknown) => unknown;
  readonly href?: string;
  readonly shortcut?: string;
  readonly group?: string;
}

const define =
  <T extends object>(kind: Parameters<typeof tagDescriptor>[0]) =>
  (options: T): T & PanelDescriptorBase =>
    tagDescriptor(kind, options);

export const definePanel = define<PanelOptions>("panel");
export const definePanelResource =
  define<PanelResourceOptions>("panel.resource");
export const definePanelRelationManager = define<PanelRelationManagerOptions>(
  "panel.relation-manager"
);
export const definePanelPage = define<PanelPageOptions>("panel.page");
export const definePanelWidget = define<PanelWidgetOptions>("panel.widget");
export const definePanelAction = define<PanelActionOptions>("panel.action");
export const definePanelField = define<PanelFieldOptions>("panel.field");
export const definePanelFilter = define<PanelFilterOptions>("panel.filter");
export const definePanelLens = define<PanelLensOptions>("panel.lens");
export const definePanelMetric = define<PanelMetricOptions>("panel.metric");
export const definePanelNotification =
  define<PanelNotificationOptions>("panel.notification");
export const definePanelTool = define<PanelToolOptions>("panel.tool");
export const definePanelView = define<PanelViewOptions>("panel.view");
export const definePanelChart = define<PanelChartOptions>("panel.chart");
export const definePanelStat = define<PanelStatOptions>("panel.stat");
export const definePanelImport = define<PanelImportOptions>("panel.import");
export const definePanelExport = define<PanelExportOptions>("panel.export");
export const definePanelCommand = define<PanelCommandOptions>("panel.command");

export type PanelDescriptor = ReturnType<typeof definePanel>;
export type PanelResourceDescriptor = ReturnType<typeof definePanelResource>;
export type PanelRelationManagerDescriptor = ReturnType<
  typeof definePanelRelationManager
>;
export type PanelPageDescriptor = ReturnType<typeof definePanelPage>;
export type PanelWidgetDescriptor = ReturnType<typeof definePanelWidget>;
export type PanelActionDescriptor = ReturnType<typeof definePanelAction>;
export type PanelFieldDescriptor = ReturnType<typeof definePanelField>;
export type PanelFilterDescriptor = ReturnType<typeof definePanelFilter>;
export type PanelLensDescriptor = ReturnType<typeof definePanelLens>;
export type PanelMetricDescriptor = ReturnType<typeof definePanelMetric>;
export type PanelNotificationDescriptor = ReturnType<
  typeof definePanelNotification
>;
export type PanelToolDescriptor = ReturnType<typeof definePanelTool>;
export type PanelViewDescriptor = ReturnType<typeof definePanelView>;
export type PanelChartDescriptor = ReturnType<typeof definePanelChart>;
export type PanelStatDescriptor = ReturnType<typeof definePanelStat>;
export type PanelImportDescriptor = ReturnType<typeof definePanelImport>;
export type PanelExportDescriptor = ReturnType<typeof definePanelExport>;
export type PanelCommandDescriptor = ReturnType<typeof definePanelCommand>;
