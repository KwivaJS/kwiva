// @kwiva/jobs — queued work: defineJob, defineTask, worker, scheduler
// (M6, Laravel-modeled; memory engine only, no wrapped engines).

export {
  defineJob,
  validateJobInput,
  computeBackoffDelay,
  executeJobOnce,
} from "./job";
export type {
  StandardSchema,
  StandardIssue,
  StandardResult,
  BackoffStrategy,
  JobExecutionContext,
  JobNext,
  JobMiddleware,
  JobSuccessContext,
  JobFailureContext,
  DefineJobOptions,
  UniqueJobOptions,
  Job,
  AnyJob,
  JobRunRef,
} from "./job";

export {
  BatchCancelledError,
  clearOverlapLocks,
  clearThrottleBuckets,
  createThrottleStore,
  getThrottleStore,
  JobReleaseError,
  resetThrottleStore,
  setThrottleStore,
  skipIfBatchCancelled,
  throttle,
  withoutOverlap,
} from "./middleware";
export type {
  JobKeyInput,
  MemoryThrottleStore,
  ThrottleOptions,
  ThrottleStore,
  WithoutOverlapOptions,
} from "./middleware";

export {
  claimUnique,
  clearUnique,
  releaseUnique,
  settleUnique,
  uniqueOwner,
} from "./queue";

export {
  createMemoryQueue,
  createJobCipher,
  createMemoryOutboxStore,
  decryptJobInput,
  drainOutbox,
  encryptJobInput,
  enqueueOutbox,
  getConnectionPriority,
  getJobCipher,
  getOutboxStore,
  isEncryptedJobInput,
  resetOutboxStore,
  setJobCipher,
  setOutboxStore,
  getDefaultEngine,
  isDurableEngine,
  queueMetricsAsync,
  resetConnectionPriorities,
  resetDefaultEngine,
  setConnectionPriorities,
  setDefaultEngine,
} from "./queue";
export type {
  DurableQueueEngine,
  FailOptions,
  QueueEngine,
  QueuedJobRecord,
  NewJobRecord,
  MemoryQueue,
  MemoryQueueOptions,
  EngineFailure,
  JobCipher,
  DrainOutboxOptions,
  DrainOutboxResult,
  EnqueueOutboxOptions,
  MemoryOutboxStore,
  OutboxRecord,
  OutboxStore,
} from "./queue";

export {
  dispatch,
  dispatchAfterResponse,
  dispatchMany,
  dispatchSync,
  dispatchChain,
  dispatchBatch,
  setDispatcher,
  resetDispatcher,
} from "./job";
export { retryFailed, retryAllFailed } from "./failed";
export type {
  DispatchOptions,
  DispatchFn,
  DispatchSyncOptions,
  ChainEntry,
  ChainOptions,
  ChainResult,
  BatchEntry,
  BatchHandle,
  BatchOptions,
  BatchResult,
} from "./job";
export type { RetryFailedOptions } from "./failed";

export {
  batchProgress,
  cancelBatch,
  clearBatchRecord,
  clearBatchRecords,
  createBatchRecord,
  getBatchRecord,
  isBatchRecordCancelled,
} from "./batch";
export type { BatchProgress, BatchRecord } from "./batch";
export {
  clearBatchCancelled,
  isBatchCancelled,
  markBatchCancelled,
} from "./batch";

export { startWorker, executeWithRetry, defaultSleeper } from "./worker";
export { createJobRuntime } from "./runtime";
export type { JobRuntime, JobRuntimeOptions } from "./runtime";
export type {
  Sleeper,
  RetryRunOptions,
  RetryResult,
  WorkerOptions,
  WorkerStats,
  WorkerHandle,
} from "./worker";

export {
  recordFailed,
  removeFailed,
  failedJobs,
  pruneFailed,
  clearFailed,
  describeFailure,
  createMemoryFailedRegistry,
  getFailedRegistry,
  resetFailedRegistry,
} from "./failed";
export type {
  FailedJob,
  FailedRegistry,
  MemoryFailedRegistry,
} from "./failed";

export {
  emitJobEvent,
  onJobEvent,
  offJobEvent,
  clearJobEvents,
} from "./events";
export type { JobEvent, JobEventHandler, JobEventPayload } from "./events";

export {
  queueHealth,
  queueMetrics,
  registerWorkerStats,
  unregisterWorkerStats,
} from "./queue";
export type { QueueHealth, QueueMetrics } from "./queue";

export { fakeQueue } from "./testing";
export type { QueueFake, DispatchedEntry } from "./testing";

export { defineTask, runTask } from "./job";
export type {
  TaskContext,
  DefineTaskOptions,
  Task,
  RunTaskOptions,
} from "./job";

export {
  assertValidTimeZone,
  isDue,
  localParts,
  nextRun,
  parseCron,
  tzParts,
} from "./schedule";
export type { CronSchedule, CronWallClock } from "./schedule";

export {
  createMemorySchedulerStore,
  startScheduler,
  withoutOverlapping,
} from "./schedule";
export type {
  MemorySchedulerStore,
  MissedRunPolicy,
  SchedulerOptions,
  SchedulerHandle,
  SchedulerStore,
  TickResult,
} from "./schedule";

export { validateJobsConfig, defaultJobsConfig } from "./config";
export type { ConnectionConfig, JobsConfig, SchedulerConfig } from "./config";
