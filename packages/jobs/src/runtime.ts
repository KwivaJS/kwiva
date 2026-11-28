// JobRuntime — boot-built owner of background-work state. Existing module
// globals remain as delegating shims; a runtime installs itself and restores
// the previous seams on dispose, so multiple apps/tests can coexist.

import {
  createJobCipher,
  createMemoryOutboxStore,
  createMemoryQueue,
  getDefaultEngine,
  getJobCipher,
  getOutboxStore,
  resetConnectionPriorities,
  setConnectionPriorities,
  setDefaultEngine,
  setJobCipher,
  setOutboxStore,
} from "./queue";
import type { JobCipher, OutboxStore, QueueEngine } from "./queue";

export interface JobRuntimeOptions {
  readonly engine?: QueueEngine;
  /** Explicit cipher; omitted means encryption stays off. */
  readonly cipher?: JobCipher;
  /** Build a cipher from a key (convenience for boot wiring). */
  readonly cipherKey?: string;
  readonly outboxStore?: OutboxStore;
  readonly priorities?: Record<string, number>;
}

/** A disposable owner of the queue engine, cipher, outbox and priorities. */
export interface JobRuntime {
  readonly engine: QueueEngine;
  readonly cipher: JobCipher | undefined;
  readonly outboxStore: OutboxStore;
  /** Install this runtime as the process-wide default. */
  install(): void;
  /** Restore the seams that were active before `install()`. */
  dispose(): void;
}

/** Build a job runtime with memory defaults. */
export function createJobRuntime(options: JobRuntimeOptions = {}): JobRuntime {
  const engine = options.engine ?? createMemoryQueue();
  const cipher =
    options.cipher ??
    (options.cipherKey !== undefined
      ? createJobCipher(options.cipherKey)
      : undefined);
  const outboxStore = options.outboxStore ?? createMemoryOutboxStore();
  let previous:
    | {
        engine: QueueEngine;
        cipher: JobCipher | undefined;
        outboxStore: OutboxStore;
      }
    | undefined;
  return {
    engine,
    cipher,
    outboxStore,
    install(): void {
      previous = {
        engine: getDefaultEngine(),
        cipher: getJobCipher(),
        outboxStore: getOutboxStore(),
      };
      setDefaultEngine(engine);
      setJobCipher(cipher);
      setOutboxStore(outboxStore);
      resetConnectionPriorities();
      if (options.priorities !== undefined) {
        setConnectionPriorities(options.priorities);
      }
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
