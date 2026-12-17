// @kwiva/panel — browser-safe composition surface.

export {
  PANEL_KIND,
  isPanelUnit,
  type PanelDescriptorBase,
  type PanelDescriptorKind,
} from "./core";
export {
  DEFAULT_PANEL_CONFIG,
  type PanelConfig,
  type PanelConfigInput,
} from "./config";
export {
  PANEL_MANIFEST_VERSION,
  type PanelManifest,
  type PanelNavDescriptor,
  type PanelDashboardDescriptor,
  type PanelModelDescriptor,
} from "./manifest";
export * from "./factories";
export * from "./security";
export * from "./views";
export * from "./fields";
export * from "./relations";
export * from "./shell";
export * from "./resources";
export * from "./analytics";
export * from "./collaboration";
export * from "./modules";
export * from "./revisions";

export * from "./actions";
export * from "./dashboards";
// Deprecated audit aliases (ADR-0142): the trail lives in @kwiva/audit.
export { redactValue } from "@kwiva/audit";
export type { AuditEvent } from "@kwiva/audit";
export type { AuditLog as AuditSink } from "@kwiva/audit";
export { createAuditSink } from "./compat-audit";
export * from "./search";
export * from "./commands";
export * from "./notifications";
export * from "./preferences";
export type PanelUnit = object;
