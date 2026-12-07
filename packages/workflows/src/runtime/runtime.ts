// Workflow runtime — one process-wide client/backend pair, mirroring the
// cache/kv/storage singleton pattern. Initialization is explicit: it opens
// connections and must never be hidden behind a module import.

import { ValidationError, type Logger } from "@kwiva/core";

import type { WorkflowsConfig } from "../config";
import { validateWorkflowsConfig } from "../config";
import type { AnyWorkflowDefinition } from "../definition";
import {
  createBackend,
  createClient,
  createWorker,
  type OwBackend,
  type OwClient,
  type OwJsonValue,
  type OwRunRecord,
  type OwWorker,
} from "../engine";

export interface WorkflowRuntime {
  readonly config: WorkflowsConfig;
  readonly backend: OwBackend;
  readonly client: OwClient;
  readonly logger?: Logger;
  readonly definitions: Map<string, AnyWorkflowDefinition>;
}

export interface WorkerHandle {
  readonly worker: OwWorker;
  tick(): Promise<number>;
  stop(): Promise<void>;
}

export interface InitWorkflowsOptions {
  /** Override config validation (tests and custom hosts). */
  readonly backend?: OwBackend;
  readonly logger?: Logger;
}

export interface StartWorkerOptions {
  readonly concurrency?: number;
  readonly leaseDurationMs?: number;
}

export interface SendSignalOptions {
  readonly signal: string;
  readonly data?: OwJsonValue;
  readonly idempotencyKey?: string;
}

let current: WorkflowRuntime | undefined;
let activeWorker: OwWorker | undefined;

/** Initialize the durable backend and workflow client. */
export async function initWorkflows(
  section: unknown,
  options: InitWorkflowsOptions = {}
): Promise<WorkflowRuntime> {
  const config = validateWorkflowsConfig(section);
  const backend = options.backend ?? (await createBackend(config));
  const client = createClient(backend, options.logger);
  current = {
    config,
    backend,
    client,
    definitions: new Map(),
    ...(options.logger === undefined ? {} : { logger: options.logger }),
  };
  activeWorker = undefined;
  return current;
}

/** The initialized runtime; throws instead of silently opening resources. */
export function getWorkflowsRuntime(): WorkflowRuntime {
  if (current === undefined) {
    throw new ValidationError(
      "workflows: not initialized — call initWorkflows() or run `kwiva workflows:work`"
    );
  }
  return current;
}

/** Client used to start, cancel, and signal workflow runs. */
export function getWorkflowsClient(): OwClient {
  return getWorkflowsRuntime().client;
}

function definitionKey(definition: AnyWorkflowDefinition): string {
  return JSON.stringify([definition.name, definition.version ?? null]);
}

/** Register discovered workflows with the client; duplicate names are skipped. */
export function registerWorkflows(
  definitions: Iterable<AnyWorkflowDefinition>
): number {
  const runtime = getWorkflowsRuntime();
  let added = 0;
  for (const definition of definitions) {
    const key = definitionKey(definition);
    if (runtime.definitions.has(key)) continue;
    runtime.client.implementWorkflow(definition.spec, definition.fn);
    runtime.definitions.set(key, definition);
    added += 1;
  }
  return added;
}

/** Start polling for workflow runs. Call `stop()` on shutdown. */
export async function startWorker(
  options: StartWorkerOptions = {}
): Promise<WorkerHandle> {
  const runtime = getWorkflowsRuntime();
  const worker = createWorker({
    backend: runtime.backend,
    workflows: [...runtime.definitions.values()],
    concurrency: options.concurrency ?? runtime.config.worker.concurrency,
    leaseDurationMs:
      options.leaseDurationMs ?? runtime.config.worker.leaseDurationMs,
    ...(runtime.logger === undefined ? {} : { logger: runtime.logger }),
  });
  await worker.start();
  activeWorker = worker;
  return {
    worker,
    tick: () => worker.tick(),
    stop: async () => {
      await worker.stop();
      if (activeWorker === worker) activeWorker = undefined;
    },
  };
}

/** Stop the worker and close the backend. Safe to call repeatedly. */
export async function resetWorkflows(): Promise<void> {
  const worker = activeWorker;
  activeWorker = undefined;
  if (worker !== undefined) await worker.stop();
  const runtime = current;
  current = undefined;
  if (runtime !== undefined) await runtime.backend.stop();
}

/** Send a named signal to workflows currently waiting on it. */
export async function sendWorkflowSignal(
  options: SendSignalOptions
): Promise<{ workflowRunIds: string[] }> {
  return getWorkflowsClient().sendSignal({
    signal: options.signal,
    ...(options.data === undefined ? {} : { data: options.data }),
    ...(options.idempotencyKey === undefined
      ? {}
      : { idempotencyKey: options.idempotencyKey }),
  });
}

/** Cancel a pending or running workflow run. */
export async function cancelWorkflowRun(id: string): Promise<void> {
  await getWorkflowsClient().cancelWorkflowRun(id);
}

/** Create a fresh run from a finished one, optionally replaying from a step. */
export async function rerunWorkflowRun(
  id: string,
  options: { fromStep?: string } = {}
): Promise<OwRunRecord> {
  return getWorkflowsClient().rerunWorkflowRun(id, options);
}
