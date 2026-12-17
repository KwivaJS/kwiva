// @kwivajs/workflows — durable, resumable workflows built on OpenWorkflow.
// App code imports only @kwivajs/*; the engine is sealed in src/engine/.

export {
  CompensationError,
  defineWorkflow,
  emitFromStep,
  isWorkflowDefinition,
  setWorkflowEventPublisher,
  tenantInput,
  tenantOf,
  useCompensation,
} from "./definition";
export type {
  AnyWorkflowDefinition,
  Compensation,
  CompensationFailure,
  CompensationOptions,
  CompensationStepFn,
  DefineWorkflowOptions,
  NormalizedWorkflowTrigger,
  WorkflowDefinition,
  WorkflowEventPublisher,
  WorkflowEventSource,
  WorkflowHandler,
  WorkflowHandle,
  WorkflowParams,
  WorkflowScheduleDeclaration,
  WorkflowTrigger,
  WorkflowTriggerOptions,
} from "./definition";

export { defaultWorkflowsConfig, validateWorkflowsConfig } from "./config";
export type {
  PgliteWorkflowConfig,
  PgliteWorkflowsConfig,
  PostgresWorkflowConfig,
  PostgresWorkflowsConfig,
  WorkflowWorkerConfig,
  WorkflowsConfig,
} from "./config";

export {
  cancelWorkflowRun,
  getRegisteredWorkflowVersions,
  getWorkflowsClient,
  getWorkflowsRuntime,
  hasWorkflowsRuntime,
  initWorkflows,
  isWorkflowVersionRegistered,
  registerWorkflows,
  retireWorkflowVersion,
  rerunWorkflowRun,
  resetWorkflows,
  sendWorkflowSignal,
  startWorker,
} from "./runtime";
export type {
  InitWorkflowsOptions,
  RetireWorkflowVersionOptions,
  SendSignalOptions,
  StartWorkerOptions,
  WorkerHandle,
  WorkflowRuntime,
  WorkflowVersionRegistration,
} from "./runtime";

export { tickWorkflows, withWorkflows } from "./testing";
export type { WithWorkflowsOptions, WorkflowsTestContext } from "./testing";

/** Structural PGLite contract hosts satisfy with their database instance. */
export type { PgliteLike } from "./engine";

// Re-exported engine types are structural contracts, not engine imports: app
// code can type steps and handles without importing `openworkflow`.
export type {
  OwHandle,
  OwJsonValue,
  OwRunMeta,
  OwRunOptions,
  OwRunRecord,
  OwSchedule,
  OwScheduleOptions,
  OwStep,
  RetryPolicy,
} from "./engine";
