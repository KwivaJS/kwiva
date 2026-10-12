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
  Job,
  AnyJob,
  JobRunRef,
} from "./define-job";

export {
  createMemoryQueue,
  getDefaultEngine,
  setDefaultEngine,
  resetDefaultEngine,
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
  BatchOptions,
  BatchResult,
} from "./dispatch";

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
  failedJobs,
  pruneFailed,
  clearFailed,
  describeFailure,
} from "./failed";
export type { FailedJob } from "./failed";

export { fakeQueue } from "./fakes";
export type { QueueFake, DispatchedEntry } from "./fakes";

export { defineTask, runTask } from "./define-task";
export type {
  TaskContext,
  DefineTaskOptions,
  Task,
  RunTaskOptions,
} from "./define-task";

export { parseCron, isDue, nextRun } from "./cron";
export type { CronSchedule } from "./cron";

export { startScheduler, withoutOverlapping } from "./scheduler";
export type {
  SchedulerOptions,
  SchedulerHandle,
  TickResult,
} from "./scheduler";

export { validateJobsConfig, defaultJobsConfig } from "./jobs-config";
export type { JobsConfig, SchedulerConfig } from "./jobs-config";
