// Queue domain — async engine contract, memory driver, unique tracker,
// metrics, outbox and the deprecated process-global seams.
export type {
  EngineFailure,
  FailOptions,
  NewJobRecord,
  QueueEngine,
  QueuedJobRecord,
} from "./engine";
export { createMemoryQueue } from "./memory";
export type { MemoryQueue, MemoryQueueOptions } from "./memory";
export { isDurableEngine } from "./durable";
export type { DurableQueueEngine } from "./durable";
export {
  getConnectionPriority,
  getDefaultEngine,
  resetConnectionPriorities,
  resetDefaultEngine,
  setConnectionPriorities,
  setDefaultEngine,
} from "./default";
export {
  claimUnique,
  clearUnique,
  releaseUnique,
  settleUnique,
  uniqueOwner,
} from "./unique";
export {
  queueHealth,
  queueMetrics,
  queueMetricsAsync,
  registerWorkerStats,
  unregisterWorkerStats,
} from "./metrics";
export type { QueueHealth, QueueMetrics } from "./metrics";
export {
  createJobCipher,
  decryptJobInput,
  encryptJobInput,
  getJobCipher,
  isEncryptedJobInput,
  setJobCipher,
} from "./crypto";
export type { JobCipher } from "./crypto";
export {
  createMemoryOutboxStore,
  drainOutbox,
  enqueueOutbox,
  getOutboxStore,
  resetOutboxStore,
  setOutboxStore,
} from "./outbox";
export type {
  DrainOutboxOptions,
  DrainOutboxResult,
  EnqueueOutboxOptions,
  MemoryOutboxStore,
  OutboxRecord,
  OutboxStore,
} from "./outbox";
