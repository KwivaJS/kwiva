// JobRuntime — owner of background-work state (Wave 4).
//
// A runtime owns its queue engine, cipher, outbox driver, failed registry and
// per-queue priorities. `dispatch`, `enqueueOutbox`, `drainOutbox` and
// `startWorker` on the runtime pass those explicitly, so two runtimes in one
// process never share state. The process-global seams (`install`/`dispose`)
// are deprecated compatibility shims for existing boot code and tests.

import type { Logger } from "@kwivajs/core";

import { dispatch } from "./job/dispatch";
import type { DispatchOptions } from "./job/dispatch";
import type { Job } from "./job/definition";
import { createMemoryFailedRegistry } from "./failed/registry";
import type { FailedRegistry } from "./failed/registry";
import {
  createJobCipher,
  createMemoryOutboxStore,
  createMemoryQueue,
  drainOutbox,
  enqueueOutbox,
  getDefaultEngine,
  getJobCipher,
  getOutboxStore,
  resetConnectionPriorities,
  setConnectionPriorities,
  setDefaultEngine,
  setJobCipher,
  setOutboxStore,
} from "./queue";
import type {
  DrainOutboxResult,
  JobCipher,
  OutboxStore,
  QueueEngine,
} from "./queue";
import { startWorker } from "./worker/worker";
import type { WorkerHandle, WorkerOptions } from "./worker/worker";

export interface JobRuntimeOptions {
  readonly engine?: QueueEngine;
  /** Explicit cipher; omitted means encryption stays off. */
  readonly cipher?: JobCipher;
  /** Build a cipher from a key (convenience for boot wiring). */
  readonly cipherKey?: string;
  readonly outboxStore?: OutboxStore;
  /** Failed-job driver; defaults to a runtime-private memory registry. */
  readonly failedRegistry?: FailedRegistry;
  /** Per-queue drain priorities (replaces the process-global map). */
  readonly priorities?: Record<string, number>;
  readonly logger?: Logger;
  /** Clock override for worker/failure stamps. */
  readonly now?: () => number;
}

/** Per-dispatch overrides that stay inside this runtime. */
export type RuntimeDispatchOptions = Omit<DispatchOptions, "engine" | "cipher">;

/** Worker options minus the seams the runtime supplies. */
export type RuntimeWorkerOptions = Omit<
  WorkerOptions,
  "engine" | "failedRegistry"
>;

/** A disposable owner of the queue engine, cipher, outbox and failures. */
export interface JobRuntime {
  readonly engine: QueueEngine;
  readonly cipher: JobCipher | undefined;
  readonly outboxStore: OutboxStore;
  readonly failedRegistry: FailedRegistry;
  readonly priorities: Readonly<Record<string, number>>;
  /** Dispatch through this runtime's engine/cipher/priority map. */
  dispatch<TInput>(
    job: Job<TInput>,
    input: TInput,
    options?: RuntimeDispatchOptions
  ): Promise<string>;
  /** Append a validated outbox row to this runtime's outbox driver. */
  enqueueOutbox<TInput>(
    job: Job<TInput>,
    input: TInput,
    options?: {
      readonly queue?: string;
      readonly delayMs?: number;
      readonly runAt?: number;
      readonly priority?: number;
      readonly encrypted?: boolean;
    }
  ): Promise<string>;
  /** Publish this runtime's outbox rows into this runtime's engine. */
  drainOutbox(options?: {
    readonly limit?: number;
  }): Promise<DrainOutboxResult>;
  /** Start a worker bound to this runtime (tracked for `close()`). */
  startWorker(options?: RuntimeWorkerOptions): WorkerHandle;
  /** Install this runtime as the process-wide default (deprecated). */
  install(): void;
  /** Restore the seams active before `install()` (deprecated). */
  dispose(): void;
  /** Stop every runtime-owned worker and the engine when it has a lifecycle. */
  close(): Promise<void>;
}

interface RuntimeSeams {
  readonly engine: QueueEngine;
  readonly cipher: JobCipher | undefined;
  readonly outboxStore: OutboxStore;
  readonly failedRegistry: FailedRegistry;
  readonly priorities: Record<string, number>;
  readonly logger: Logger | undefined;
  readonly now: (() => number) | undefined;
}

/** Resolve defaults once; everything downstream reads this object. */
function resolveSeams(options: JobRuntimeOptions): RuntimeSeams {
  return {
    engine: options.engine ?? createMemoryQueue(),
    cipher:
      options.cipher ??
      (options.cipherKey !== undefined
        ? createJobCipher(options.cipherKey)
        : undefined),
    outboxStore: options.outboxStore ?? createMemoryOutboxStore(),
    failedRegistry: options.failedRegistry ?? createMemoryFailedRegistry(),
    priorities: { ...(options.priorities ?? {}) },
    logger: options.logger,
    now: options.now,
  };
}

function dispatchOps(seams: RuntimeSeams): Pick<JobRuntime, "dispatch"> {
  return {
    dispatch<TInput>(
      job: Job<TInput>,
      input: TInput,
      dispatchOptions: RuntimeDispatchOptions = {}
    ): Promise<string> {
      const queue = dispatchOptions.queue ?? job.queue;
      const priority =
        dispatchOptions.priority ??
        job.priority ??
        seams.priorities[queue] ??
        0;
      return dispatch(job, input, {
        ...dispatchOptions,
        engine: seams.engine,
        priority,
        ...(seams.cipher === undefined ? {} : { cipher: seams.cipher }),
        ...(seams.now === undefined ? {} : { now: seams.now }),
      });
    },
  };
}

function outboxOps(
  seams: RuntimeSeams
): Pick<JobRuntime, "enqueueOutbox" | "drainOutbox"> {
  return {
    enqueueOutbox<TInput>(
      job: Job<TInput>,
      input: TInput,
      outboxOptions: {
        readonly queue?: string;
        readonly delayMs?: number;
        readonly runAt?: number;
        readonly priority?: number;
        readonly encrypted?: boolean;
      } = {}
    ): Promise<string> {
      return enqueueOutbox(job, input, {
        ...outboxOptions,
        store: seams.outboxStore,
        ...(seams.cipher === undefined ? {} : { cipher: seams.cipher }),
        ...(seams.now === undefined ? {} : { now: seams.now }),
      });
    },
    drainOutbox(drainOptions: { readonly limit?: number } = {}) {
      return drainOutbox({
        store: seams.outboxStore,
        engine: seams.engine,
        ...(drainOptions.limit === undefined
          ? {}
          : { limit: drainOptions.limit }),
      });
    },
  };
}

function workerOps(
  seams: RuntimeSeams,
  workers: Set<WorkerHandle>
): Pick<JobRuntime, "startWorker"> {
  return {
    startWorker(workerOptions: RuntimeWorkerOptions = {}): WorkerHandle {
      const handle = startWorker({
        ...workerOptions,
        engine: seams.engine,
        failedRegistry: seams.failedRegistry,
        ...(seams.logger === undefined ? {} : { logger: seams.logger }),
        ...(seams.now === undefined ? {} : { now: seams.now }),
      });
      workers.add(handle);
      return handle;
    },
  };
}

function globalOps(
  seams: RuntimeSeams
): Pick<JobRuntime, "install" | "dispose"> {
  let previous:
    | {
        engine: QueueEngine;
        cipher: JobCipher | undefined;
        outboxStore: OutboxStore;
      }
    | undefined;
  return {
    install(): void {
      previous = {
        engine: getDefaultEngine(),
        cipher: getJobCipher(),
        outboxStore: getOutboxStore(),
      };
      setDefaultEngine(seams.engine);
      setJobCipher(seams.cipher);
      setOutboxStore(seams.outboxStore);
      resetConnectionPriorities();
      setConnectionPriorities(seams.priorities);
    },
    dispose(): void {
      if (previous === undefined) return;
      setDefaultEngine(previous.engine);
      setJobCipher(previous.cipher);
      setOutboxStore(previous.outboxStore);
      previous = undefined;
      resetConnectionPriorities();
    },
  };
}

/** Build a job runtime with memory defaults. */
export function createJobRuntime(options: JobRuntimeOptions = {}): JobRuntime {
  const seams = resolveSeams(options);
  const workers = new Set<WorkerHandle>();
  return {
    engine: seams.engine,
    cipher: seams.cipher,
    outboxStore: seams.outboxStore,
    failedRegistry: seams.failedRegistry,
    priorities: seams.priorities,
    ...dispatchOps(seams),
    ...outboxOps(seams),
    ...workerOps(seams, workers),
    ...globalOps(seams),
    async close(): Promise<void> {
      await Promise.allSettled([...workers].map((worker) => worker.stop()));
      workers.clear();
      const stoppable = seams.engine as Partial<{ stop(): Promise<void> }>;
      if (typeof stoppable.stop === "function") await stoppable.stop();
    },
  };
}
