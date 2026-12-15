// Definition domain — the app-facing workflow factory and compensation helper.
export { CompensationError, useCompensation } from "./compensation";
export type {
  Compensation,
  CompensationFailure,
  CompensationOptions,
  CompensationStepFn,
} from "./compensation";
export { defineWorkflow, isWorkflowDefinition } from "./define-workflow";
export {
  emitFromStep,
  mountWorkflowTriggers,
  normalizeWorkflowTrigger,
  setWorkflowEventPublisher,
  unmountWorkflowTriggers,
} from "./event-bridge";
export { envelopeTenant, tenantInput, tenantOf } from "./tenant";
export type {
  NormalizedWorkflowTrigger,
  WorkflowEventPublisher,
  WorkflowEventSource,
  WorkflowTrigger,
  WorkflowTriggerOptions,
} from "./event-bridge";
export type {
  AnyWorkflowDefinition,
  DefineWorkflowOptions,
  WorkflowDefinition,
  WorkflowHandler,
  WorkflowHandle,
  WorkflowParams,
  WorkflowScheduleDeclaration,
} from "./define-workflow";
