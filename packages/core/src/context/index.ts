// @kwivajs/core — context domain: app + request context.
export {
  authScopeKey,
  authScopeOf,
  currentAuth,
  runWithAuth,
  stashAuthScope,
} from "./auth-als";
export type { AuthScope } from "./auth-als";
export { currentRequest, runWithRequest } from "./request-als";
export { runWithBatch, currentBatchId } from "./batch-als";
export type { BatchScope } from "./batch-als";
export {
  currentTenant,
  runWithTenant,
  tenantKeyToken,
  tenantPrefix,
} from "./tenant-als";
export type { TenantScope } from "./tenant-als";
export {
  currentTransaction,
  currentTransactionId,
  flushTransactionCommit,
  flushTransactionRollback,
  onTransactionCommit,
  onTransactionRollback,
  runInTransaction,
} from "./transaction-als";
export type {
  TransactionFlushError,
  TransactionScope,
} from "./transaction-als";
export { currentContext, hasContextScope, runWithContext } from "./context-als";
export {
  captureExecutionMetadata,
  currentExecutionMetadata,
  runWithExecutionMetadata,
  traceIdFromTraceparent,
} from "./execution-metadata";
export type { ExecutionActor, ExecutionMetadata } from "./execution-metadata";
export { createAppContext, createContext } from "./context";
export type {
  AppContext,
  PermissionChecker,
  QueryValue,
  QueryValues,
  RequestContext,
  RequestContextWith,
  ServiceBag,
  Session,
  User,
} from "./context";
