// @kwiva/jobs — queued work: defineJob, defineTask, worker, scheduler
// (M6, Laravel-modeled; memory engine only, no wrapped engines).

export {
  defineJob,
  validateJobInput,
  computeBackoffDelay,
  executeJobOnce,
} from "./define-job";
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
} from "./define-job";

export {
  BatchCancelledError,
  clearOverlapLocks,
  clearThrottleBuckets,
  JobReleaseError,
  skipIfBatchCancelled,
  throttle,
  withoutOverlap,
} from "./middleware";
export type {
  JobKeyInput,
  ThrottleOptions,
  WithoutOverlapOptions,
} from "./middleware";

export {
  claimUnique,
  clearUnique,
  releaseUnique,
  settleUnique,
  uniqueOwner,
} from "./unique";

export {
  createMemoryQueue,
  getConnectionPriority,
  getDefaultEngine,
  resetConnectionPriorities,
  resetDefaultEngine,
  setConnectionPriorities,
  setDefaultEngine,
} from "./queue";
export type {
  QueueEngine,
  QueuedJobRecord,
  NewJobRecord,
  MemoryQueue,
  MemoryQueueOptions,
  EngineFailure,
} from "./queue";

export {
  dispatch,
  dispatchSync,
  dispatchChain,
  dispatchBatch,
  retryFailed,
  retryAllFailed,
  setDispatcher,
  resetDispatcher,
} from "./dispatch";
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
  RetryFailedOptions,
} from "./dispatch";

export {
  batchProgress,
  cancelBatch,
  clearBatchRecord,
  clearBatchRecords,
  createBatchRecord,
  getBatchRecord,
  isBatchRecordCancelled,
} from "./batches";
export type { BatchProgress, BatchRecord } from "./batches";
export {
  clearBatchCancelled,
  isBatchCancelled,
  markBatchCancelled,
} from "./batch-state";

export { startWorker, executeWithRetry, defaultSleeper } from "./worker";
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
} from "./failed";
export type { FailedJob } from "./failed";

export {
  emitJobEvent,
  onJobEvent,
  offJobEvent,
  clearJobEvents,
} from "./job-events";
export type { JobEvent, JobEventHandler, JobEventPayload } from "./job-events";

export {
  queueMetrics,
  registerWorkerStats,
  unregisterWorkerStats,
} from "./metrics";
export type { QueueMetrics } from "./metrics";

export { fakeQueue } from "./fakes";
export type { QueueFake, DispatchedEntry } from "./fakes";

export { defineTask, runTask } from "./define-task";
export type {
  TaskContext,
  DefineTaskOptions,
  Task,
  RunTaskOptions,
} from "./define-task";

export {
  assertValidTimeZone,
  isDue,
  localParts,
  nextRun,
  parseCron,
  tzParts,
} from "./cron";
export type { CronSchedule, CronWallClock } from "./cron";

export { startScheduler, withoutOverlapping } from "./scheduler";
export type {
  SchedulerOptions,
  SchedulerHandle,
  TickResult,
} from "./scheduler";

export { validateJobsConfig, defaultJobsConfig } from "./jobs-config";
export type {
  ConnectionConfig,
  JobsConfig,
  SchedulerConfig,
} from "./jobs-config";
