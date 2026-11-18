// Failed domain — failed-job registry + retry entry points.
export {
  clearFailed,
  describeFailure,
  failedJobs,
  pruneFailed,
  recordFailed,
  removeFailed,
} from "./registry";
export type { FailedJob } from "./registry";
export { retryAllFailed, retryFailed } from "./retry";
export type { RetryFailedOptions } from "./retry";
