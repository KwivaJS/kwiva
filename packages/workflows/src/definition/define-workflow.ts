// defineWorkflow — Kwiva-facing durable workflow factory (ADR-0009).
// OpenWorkflow's step API is passed through unchanged: replay correctness
// depends on its exact semantics.

import { ValidationError, type StandardSchema } from "@kwivajs/core";

import type {
  OwFn,
  OwParams,
  OwRunMeta,
  OwRunOptions,
  OwRunRecord,
  OwSchedule,
  OwScheduleOptions,
  OwSpec,
  OwStep,
  RetryPolicy,
} from "../engine";
import { adaptWorkflowHandle, createWorkflowSpec } from "../engine";
import { getWorkflowsRuntime } from "../runtime";
import {
  normalizeWorkflowTrigger,
  type NormalizedWorkflowTrigger,
  type WorkflowTrigger,
} from "./event-bridge";
import { runWithCompensation } from "./compensation";

export interface WorkflowParams<Input> {
  readonly input: Input;
  readonly step: OwStep;
  readonly version: string | null;
  readonly run: OwRunMeta;
}

export type WorkflowHandler<Input, Output> = (
  params: WorkflowParams<Input>
) => Promise<Output> | Output;

export interface WorkflowScheduleDeclaration<Input> extends OwScheduleOptions {
  readonly input?: Input;
}

export interface DefineWorkflowOptions<Input, RawInput = Input> {
  /** Stable durable identity — changing it orphans in-flight runs. */
  readonly name: string;
  readonly version?: string;
  readonly schema?: StandardSchema<Input>;
  readonly retryPolicy?: Partial<RetryPolicy>;
  readonly schedules?: ReadonlyArray<WorkflowScheduleDeclaration<RawInput>>;
  /** Start a run when this event fires (idempotent by envelope id). */
  readonly triggerOn?: WorkflowTrigger<RawInput>;
  /**
   * Resolve the tenant from an input for diagnostics. Tenant-scoped workflows
   * carry `tenantId` in their input (the engine has no tenant metadata).
   */
  readonly tenant?: (input: RawInput) => string | undefined;
}

export interface WorkflowHandle<Output> {
  readonly workflowRun: OwRunRecord;
  result(options?: { timeoutMs?: number }): Promise<Output>;
  cancel(): Promise<void>;
}

export interface WorkflowDefinition<
  Input = unknown,
  Output = unknown,
  RawInput = Input,
> {
  /** Kwiva identity: the exported const name (ADR-0009). */
  readonly name: string;
  readonly version?: string;
  /** Normalized event trigger, when declared. */
  readonly triggerOn?: NormalizedWorkflowTrigger<RawInput>;
  /** Tenant extractor, when declared. */
  readonly tenant?: (input: RawInput) => string | undefined;
  readonly spec: OwSpec<Input, Output, RawInput>;
  readonly fn: OwFn<Input, Output, RawInput>;
  start(
    input?: RawInput,
    options?: OwRunOptions
  ): Promise<WorkflowHandle<Output>>;
  schedule(
    input: RawInput | undefined,
    options: OwScheduleOptions
  ): Promise<OwSchedule>;
}

function validateName(name: unknown): string {
  if (typeof name !== "string" || name.trim().length === 0) {
    throw new ValidationError(
      "defineWorkflow: name must be a non-empty string"
    );
  }
  return name;
}

/** Define a durable workflow and its start/schedule helpers. */
export function defineWorkflow<Input, Output, RawInput = Input>(
  options: DefineWorkflowOptions<Input, RawInput>,
  handler: WorkflowHandler<Input, Output>
): WorkflowDefinition<Input, Output, RawInput> {
  if (typeof handler !== "function") {
    throw new ValidationError("defineWorkflow: handler must be a function");
  }
  const name = validateName(options.name);
  const spec = createWorkflowSpec<Input, Output, RawInput>({
    name,
    ...(options.version === undefined ? {} : { version: options.version }),
    ...(options.schema === undefined ? {} : { schema: options.schema }),
    ...(options.retryPolicy === undefined
      ? {}
      : { retryPolicy: options.retryPolicy }),
    ...(options.schedules === undefined
      ? {}
      : { schedules: options.schedules }),
  });

  const fn: OwFn<Input, Output, RawInput> = (params: OwParams<Input>) =>
    runWithCompensation(() =>
      handler({
        input: params.input,
        step: params.step,
        version: params.version,
        run: params.run,
      })
    );

  const triggerOn =
    options.triggerOn === undefined
      ? undefined
      : normalizeWorkflowTrigger(options.triggerOn);

  return {
    name,
    ...(options.version === undefined ? {} : { version: options.version }),
    ...(triggerOn === undefined ? {} : { triggerOn }),
    ...(options.tenant === undefined ? {} : { tenant: options.tenant }),
    spec,
    fn,
    async start(input, runOptions) {
      const client = getWorkflowsRuntime().client;
      const handle = await client.runWorkflow(spec, input, runOptions);
      return adaptWorkflowHandle<Output>(handle);
    },
    async schedule(input, scheduleOptions) {
      return getWorkflowsRuntime().client.scheduleWorkflow(
        spec,
        input,
        scheduleOptions
      );
    },
  };
}

/** Type-erased workflow used by registries and discovery. */
export type AnyWorkflowDefinition = WorkflowDefinition<any, any, any>;

/** Type guard for discovered workflow units. */
export function isWorkflowDefinition(
  value: unknown
): value is AnyWorkflowDefinition {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { spec?: unknown; fn?: unknown };
  const spec = candidate.spec as { name?: unknown } | undefined;
  return (
    typeof spec === "object" &&
    spec !== null &&
    typeof spec.name === "string" &&
    typeof candidate.fn === "function"
  );
}
