// Panel discovery tag. Core only sees an opaque object; the tag lets Panel
// ignore helper exports from barrel files.

export const PANEL_KIND = "panel.descriptor" as const;

export type PanelDescriptorKind =
  | "panel"
  | "panel.resource"
  | "panel.relation-manager"
  | "panel.page"
  | "panel.widget"
  | "panel.action"
  | "panel.field"
  | "panel.filter"
  | "panel.lens"
  | "panel.metric"
  | "panel.notification"
  | "panel.tool"
  | "panel.view"
  | "panel.chart"
  | "panel.stat"
  | "panel.import"
  | "panel.export"
  | "panel.command";

export interface PanelDescriptorBase {
  readonly kind: PanelDescriptorKind;
  readonly [PANEL_KIND]: true;
  readonly label: string;
  readonly ability?: string;
  readonly module?: string;
  readonly key?: string;
}

export function isPanelUnit(unit: unknown): unit is PanelDescriptorBase {
  return (
    typeof unit === "object" &&
    unit !== null &&
    (unit as Record<string, unknown>)[PANEL_KIND] === true
  );
}

export function tagDescriptor<T extends object>(
  kind: PanelDescriptorKind,
  options: T
): T & PanelDescriptorBase {
  return Object.freeze({
    ...options,
    kind,
    [PANEL_KIND]: true,
  }) as T & PanelDescriptorBase;
}
