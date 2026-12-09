// Workflow runtime — one process-wide client/backend pair, mirroring the
// cache/kv/storage singleton pattern. Initialization is explicit: it opens
// connections and must never be hidden behind a module import.
//
// Test harnesses and other concurrent callers run inside an AsyncLocalStorage
// scope, so each one owns its runtime and workers instead of sharing the
// process-wide slot.

import { AsyncLocalStorage } from "node:async_hooks";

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

interface RuntimeScope {
  readonly runtime: WorkflowRuntime;
  readonly workers: Set<OwWorker>;
  stopped: boolean;
}

const scopeStorage = new AsyncLocalStorage<RuntimeScope>();
let current: WorkflowRuntime | undefined;
const processWorkers = new Set<OwWorker>();

function activeScope(): RuntimeScope | undefined {
  return scopeStorage.getStore();
}

function activeWorkers(): Set<OwWorker> {
  return activeScope()?.workers ?? processWorkers;
}

async function stopWorkers(workers: Set<OwWorker>): Promise<void> {
  const pending = [...workers];
  workers.clear();
  for (const worker of pending) await worker.stop();
}

async function createRuntime(
  section: unknown,
  options: InitWorkflowsOptions
): Promise<WorkflowRuntime> {
  const config = validateWorkflowsConfig(section);
  const backend = options.backend ?? (await createBackend(config));
  return {
    config,
    backend,
    client: createClient(backend, options.logger),
    definitions: new Map(),
    ...(options.logger === undefined ? {} : { logger: options.logger }),
  };
}

async function disposeScope(scope: RuntimeScope): Promise<void> {
  if (scope.stopped) return;
  scope.stopped = true;
  await stopWorkers(scope.workers);
  await scope.runtime.backend.stop();
}

async function disposeProcessRuntime(): Promise<void> {
  await stopWorkers(processWorkers);
  const previous = current;
  current = undefined;
  if (previous !== undefined) await previous.backend.stop();
}

/** Initialize the durable backend and workflow client. */
export async function initWorkflows(
  section: unknown,
  options: InitWorkflowsOptions = {}
): Promise<WorkflowRuntime> {
  const runtime = await createRuntime(section, options);
  // Replacing the runtime must not leave the previous backend or workers
  // running.
  await disposeProcessRuntime();
  current = runtime;
  return runtime;
}

/** Run `fn` against an isolated runtime scope (used by the test harness). */
export async function withWorkflowRuntimeScope<T>(
  section: unknown,
  options: InitWorkflowsOptions,
  fn: (runtime: WorkflowRuntime) => Promise<T>
): Promise<T> {
  const runtime = await createRuntime(section, options);
  const scope: RuntimeScope = { runtime, workers: new Set(), stopped: false };
  try {
    return await scopeStorage.run(scope, () => fn(runtime));
  } finally {
    await disposeScope(scope);
  }
}

/** The initialized runtime; throws instead of silently opening resources. */
export function getWorkflowsRuntime(): WorkflowRuntime {
  const runtime = activeScope()?.runtime ?? current;
  if (runtime === undefined) {
    throw new ValidationError(
      "workflows: not initialized — call initWorkflows() or run `kwiva workflows:work`"
    );
  }
  return runtime;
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
  const workers = activeWorkers();
  const worker = createWorker({
    backend: runtime.backend,
    workflows: [...runtime.definitions.values()],
    concurrency: options.concurrency ?? runtime.config.worker.concurrency,
    leaseDurationMs:
      options.leaseDurationMs ?? runtime.config.worker.leaseDurationMs,
    ...(runtime.logger === undefined ? {} : { logger: runtime.logger }),
  });
  await worker.start();
  workers.add(worker);
  let active = true;
  return {
    worker,
    tick: () => worker.tick(),
    stop: async () => {
      if (!active) return;
      active = false;
      workers.delete(worker);
      await worker.stop();
    },
  };
}

/** Stop every worker and close the backend. Safe to call repeatedly. */
export async function resetWorkflows(): Promise<void> {
  const scope = activeScope();
  if (scope !== undefined) {
    await disposeScope(scope);
    return;
  }
  await disposeProcessRuntime();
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
