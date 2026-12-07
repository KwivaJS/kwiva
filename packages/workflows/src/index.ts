// @kwiva/workflows — durable, resumable workflows built on OpenWorkflow.
// App code imports only @kwiva/*; the engine is sealed in src/engine/.

export { defineWorkflow, isWorkflowDefinition } from "./definition";
export type {
  AnyWorkflowDefinition,
  DefineWorkflowOptions,
  WorkflowDefinition,
  WorkflowHandler,
  WorkflowHandle,
  WorkflowParams,
  WorkflowScheduleDeclaration,
} from "./definition";

export { defaultWorkflowsConfig, validateWorkflowsConfig } from "./config";
export type {
  PostgresWorkflowConfig,
  WorkflowWorkerConfig,
  WorkflowsConfig,
} from "./config";

export {
  cancelWorkflowRun,
  getWorkflowsClient,
  getWorkflowsRuntime,
  initWorkflows,
  registerWorkflows,
  rerunWorkflowRun,
  resetWorkflows,
  sendWorkflowSignal,
  startWorker,
} from "./runtime";
export type {
  InitWorkflowsOptions,
  SendSignalOptions,
  StartWorkerOptions,
  WorkerHandle,
  WorkflowRuntime,
} from "./runtime";

export { tickWorkflows, withWorkflows } from "./testing";
export type { WithWorkflowsOptions, WorkflowsTestContext } from "./testing";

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
