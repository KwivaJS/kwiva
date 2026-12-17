// Workflow runtime — one process-wide client/backend pair, mirroring the
// cache/kv/storage singleton pattern. Initialization is explicit: it opens
// connections and must never be hidden behind a module import.
//
// Test harnesses and other concurrent callers run inside an AsyncLocalStorage
// scope, so each one owns its runtime and workers instead of sharing the
// process-wide slot.

import { AsyncLocalStorage } from "node:async_hooks";

import { ConflictError, ValidationError, type Logger } from "@kwivajs/core";

import type { WorkflowsConfig } from "../config";
import { validateWorkflowsConfig } from "../config";
import type { AnyWorkflowDefinition } from "../definition";
import {
  mountWorkflowTriggers,
  unmountWorkflowTriggers,
} from "../definition/event-bridge";
import {
  createBackend,
  createClient,
  createWorker,
  type OwBackend,
  type OwClient,
  type OwJsonValue,
  type OwRunRecord,
  type OwWorker,
  type PgliteLike,
} from "../engine";

/** One registered workflow identity: durable name plus version. */
export interface WorkflowVersionRegistration {
  readonly name: string;
  readonly version: string | null;
}

export interface RetireWorkflowVersionOptions {
  /** Retire even while runs of this version are pending, running or sleeping. */
  readonly force?: boolean;
}

export interface WorkflowRuntime {
  readonly config: WorkflowsConfig;
  readonly backend: OwBackend;
  readonly client: OwClient;
  readonly logger?: Logger;
  readonly definitions: Map<string, AnyWorkflowDefinition>;
  /** Every registered name@version, in registration order. */
  getRegisteredWorkflowVersions(): WorkflowVersionRegistration[];
  /** Whether this exact name@version is registered. */
  isWorkflowVersionRegistered(name: string, version: string | null): boolean;
  /**
   * Remove a name@version from the registry. Refuses while runs of that
   * version are in flight unless `{ force: true }` is passed.
   */
  retireWorkflowVersion(
    name: string,
    version: string | null,
    options?: RetireWorkflowVersionOptions
  ): Promise<boolean>;
}

export interface WorkerHandle {
  readonly worker: OwWorker;
  tick(): Promise<number>;
  stop(): Promise<void>;
}

export interface InitWorkflowsOptions {
  /** Override config validation (tests and custom hosts). */
  readonly backend?: OwBackend;
  /** Embedded database for the `pglite` backend (host-owned instance). */
  readonly pglite?: PgliteLike;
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
  const backend =
    options.backend ?? (await createBackend(config, options.pglite));
  const definitions = new Map<string, AnyWorkflowDefinition>();
  return {
    config,
    backend,
    client: createClient(backend, options.logger),
    definitions,
    getRegisteredWorkflowVersions: () => registeredVersions(definitions),
    isWorkflowVersionRegistered: (name, version) =>
      definitions.has(versionKey(name, version)),
    retireWorkflowVersion: (name, version, retireOptions = {}) =>
      retireVersion(backend, definitions, name, version, retireOptions),
    ...(options.logger === undefined ? {} : { logger: options.logger }),
  };
}

async function disposeScope(scope: RuntimeScope): Promise<void> {
  if (scope.stopped) return;
  scope.stopped = true;
  unmountWorkflowTriggers(scope.runtime);
  await stopWorkers(scope.workers);
  await scope.runtime.backend.stop();
}

async function disposeProcessRuntime(): Promise<void> {
  await stopWorkers(processWorkers);
  const previous = current;
  current = undefined;
  if (previous !== undefined) {
    unmountWorkflowTriggers(previous);
    await previous.backend.stop();
  }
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

/** Whether a workflow runtime is initialized in this scope or process. */
export function hasWorkflowsRuntime(): boolean {
  return (activeScope()?.runtime ?? current) !== undefined;
}

/** The initialized runtime; throws instead of silently opening resources. */
export function getWorkflowsRuntime(): WorkflowRuntime {
  const runtime = activeScope()?.runtime ?? current;
  if (runtime === undefined) {
    throw new ValidationError(
      "workflows: not initialized — boot the app (src/config/workflows.ts) or call initWorkflows()"
    );
  }
  return runtime;
}

/** Client used to start, cancel, and signal workflow runs. */
export function getWorkflowsClient(): OwClient {
  return getWorkflowsRuntime().client;
}

function versionKey(name: string, version: string | null): string {
  return JSON.stringify([name, version]);
}

function definitionKey(definition: AnyWorkflowDefinition): string {
  return versionKey(definition.name, definition.version ?? null);
}

function versionLabel(name: string, version: string | null): string {
  return version === null
    ? `workflow "${name}" (unversioned)`
    : `workflow "${name}" version "${version}"`;
}

function registeredVersions(
  definitions: ReadonlyMap<string, AnyWorkflowDefinition>
): WorkflowVersionRegistration[] {
  return [...definitions.values()].map((definition) => ({
    name: definition.name,
    version: definition.version ?? null,
  }));
}

const IN_FLIGHT_RUN_STATUSES = ["pending", "running", "sleeping"] as const;
const RETIREMENT_PAGE_SIZE = 100;

/**
 * Page every in-flight run of `name` and keep the ones pinned to `version`.
 * The backend filters by workflow name and status only, so the version match
 * happens here; retirement therefore stays conservative.
 */
async function inFlightRuns(
  backend: OwBackend,
  name: string,
  version: string | null
): Promise<OwRunRecord[]> {
  const matches: OwRunRecord[] = [];
  for (const status of IN_FLIGHT_RUN_STATUSES) {
    let after: string | undefined;
    for (;;) {
      const page = await backend.listWorkflowRuns({
        workflowName: name,
        status,
        limit: RETIREMENT_PAGE_SIZE,
        ...(after === undefined ? {} : { after }),
      });
      matches.push(...page.data.filter((run) => run.version === version));
      const next = page.pagination.next;
      if (next === null || next === after) break;
      after = next;
    }
  }
  return matches;
}

async function retireVersion(
  backend: OwBackend,
  definitions: Map<string, AnyWorkflowDefinition>,
  name: string,
  version: string | null,
  options: RetireWorkflowVersionOptions
): Promise<boolean> {
  if (options.force !== true) {
    const inFlight = await inFlightRuns(backend, name, version);
    if (inFlight.length > 0) {
      throw new ConflictError(
        `workflows: ${versionLabel(name, version)} still has ${inFlight.length} in-flight run(s); drain them or pass { force: true }`
      );
    }
  }
  return definitions.delete(versionKey(name, version));
}

/**
 * Register discovered workflows with the client. Re-registering the identical
 * definition is idempotent; a different definition for the same name@version
 * is a conflict.
 */
export function registerWorkflows(
  definitions: Iterable<AnyWorkflowDefinition>
): number {
  const runtime = getWorkflowsRuntime();
  let added = 0;
  for (const definition of definitions) {
    const key = definitionKey(definition);
    const existing = runtime.definitions.get(key);
    if (existing !== undefined) {
      if (existing === definition) continue;
      throw new ConflictError(
        `workflows: ${versionLabel(definition.name, definition.version ?? null)} is already registered with a different definition`
      );
    }
    try {
      runtime.client.implementWorkflow(definition.spec, definition.fn);
    } catch (error) {
      // The engine registry outlives retirement (it has no unregister API).
      throw new ConflictError(
        `workflows: ${versionLabel(definition.name, definition.version ?? null)} is already registered with the engine`,
        { cause: error }
      );
    }
    runtime.definitions.set(key, definition);
    mountWorkflowTriggers(runtime, definition);
    added += 1;
  }
  return added;
}

/** Every registered workflow name@version, in registration order. */
export function getRegisteredWorkflowVersions(): WorkflowVersionRegistration[] {
  return getWorkflowsRuntime().getRegisteredWorkflowVersions();
}

/** Whether this exact workflow name@version is registered. */
export function isWorkflowVersionRegistered(
  name: string,
  version: string | null
): boolean {
  return getWorkflowsRuntime().isWorkflowVersionRegistered(name, version);
}

/**
 * Retire a workflow version from the registry. Refuses while runs of that
 * version could still be in flight (the backend is checked conservatively by
 * name, status and version); pass `{ force: true }` once the caller has
 * verified they drained. Existing workers keep their captured definitions, so
 * force-retiring may strand in-flight replay.
 */
export async function retireWorkflowVersion(
  name: string,
  version: string | null,
  options: RetireWorkflowVersionOptions = {}
): Promise<boolean> {
  return getWorkflowsRuntime().retireWorkflowVersion(name, version, options);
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
