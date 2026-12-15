// Event bridge for workflows.
//
// `triggerOn` starts a run when an event fires, using the event envelope id as
// the engine idempotency key so a redelivered event cannot start a second run.
// `emitFromStep` publishes from inside `step.run`, so a replayed workflow does
// not publish twice.
//
// The source is structural: @kwiva/workflows does not import @kwiva/events.

import { ValidationError } from "@kwiva/core";

import type { OwStep } from "../engine";
import type { AnyWorkflowDefinition } from "./define-workflow";
import type { WorkflowRuntime } from "../runtime/runtime";

/** Minimal event surface the bridge needs (a KwivaEvent satisfies it). */
export interface WorkflowEventSource {
  readonly name?: string;
  on(
    listener: string,
    handler: (
      payload: Record<string, unknown>,
      envelope?: unknown
    ) => unknown
  ): () => void;
}

/** Options form of a trigger, with an optional input mapper. */
export interface WorkflowTriggerOptions<RawInput> {
  readonly event: WorkflowEventSource;
  readonly input?: (
    payload: Record<string, unknown>,
    envelope?: unknown
  ) => RawInput | Promise<RawInput>;
}

/** A bare event source or an explicit trigger declaration. */
export type WorkflowTrigger<RawInput> =
  | WorkflowEventSource
  | WorkflowTriggerOptions<RawInput>;

/** Normalized trigger stored on the workflow definition. */
export interface NormalizedWorkflowTrigger<RawInput> {
  readonly event: WorkflowEventSource;
  readonly input?: WorkflowTriggerOptions<RawInput>["input"];
}

/** Accept either trigger form. */
export function normalizeWorkflowTrigger<RawInput>(
  trigger: WorkflowTrigger<RawInput>
): NormalizedWorkflowTrigger<RawInput> {
  if ("event" in trigger) return trigger;
  return { event: trigger };
}

function envelopeId(envelope: unknown): string | undefined {
  if (typeof envelope !== "object" || envelope === null) return undefined;
  const id = (envelope as { id?: unknown }).id;
  return typeof id === "string" && id.length > 0 ? id : undefined;
}

const cleanups = new WeakMap<WorkflowRuntime, Array<() => void>>();

/** Subscribe one workflow's trigger to its event source. */
export function mountWorkflowTriggers(
  runtime: WorkflowRuntime,
  definition: AnyWorkflowDefinition
): void {
  const trigger = definition.triggerOn;
  if (trigger === undefined) return;
  const off = trigger.event.on(
    `workflow:${definition.name}`,
    (payload, envelope) => {
      const run = async (): Promise<void> => {
        const input =
          trigger.input === undefined
            ? payload
            : await trigger.input(payload, envelope);
        const id = envelopeId(envelope);
        await definition.start(
          input,
          id === undefined ? undefined : { idempotencyKey: id }
        );
      };
      return run();
    }
  );
  const list = cleanups.get(runtime) ?? [];
  list.push(off);
  cleanups.set(runtime, list);
}

/** Detach every trigger mounted for `runtime`. */
export function unmountWorkflowTriggers(runtime: WorkflowRuntime): void {
  const list = cleanups.get(runtime);
  if (list === undefined) return;
  cleanups.delete(runtime);
  for (const off of list) off();
}

/** Publication seam used by `emitFromStep`. */
export type WorkflowEventPublisher = (
  name: string,
  payload: Record<string, unknown>
) => Promise<void> | void;

let publisher: WorkflowEventPublisher | undefined;

/** Install (or clear) the publisher; returns a restore handle. */
export function setWorkflowEventPublisher(
  next: WorkflowEventPublisher | undefined
): () => void {
  const previous = publisher;
  publisher = next;
  return () => {
    publisher = previous;
  };
}

/**
 * Publish an event from inside a durable step. Replay returns the memoized
 * step result instead of publishing again. Requires an installed publisher.
 */
export async function emitFromStep(
  step: OwStep,
  name: string,
  payload: Record<string, unknown>
): Promise<void> {
  const publish = publisher;
  if (publish === undefined) {
    throw new ValidationError(
      "emitFromStep: no workflow event publisher installed"
    );
  }
  await step.run({ name: `emit:${name}` }, () => publish(name, payload));
}
