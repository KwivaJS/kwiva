// @kwivajs/audit — runtime domain: init, ambient helper, prune entry point.
export {
  audit,
  getAuditLog,
  getAuditRuntime,
  initAudit,
  pruneAudit,
  requireAuditLog,
  resetAudit,
} from "./runtime";
export type { InitAuditOptions } from "./runtime";
export { setAuditRuntime } from "./state";
export type { AuditRuntime } from "./state";
