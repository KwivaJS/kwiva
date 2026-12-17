// @kwivajs/audit — log domain: append/query/verify/prune over a row store.
export { createAuditLog } from "./log";
export type { AuditLog, AuditLogOptions, AuditVerifyOptions } from "./log";
export {
  DEFAULT_AUDIT_PAGE,
  MAX_AUDIT_PAGE,
  cursorFor,
  cursorOffset,
  matchesQuery,
  pageSize,
  storeFilter,
} from "./query";
export type { AuditPage, AuditQuery } from "./query";
export { pruneAuditEvents } from "./prune";
export type { PruneAuditOptions, PruneAuditResult } from "./prune";
