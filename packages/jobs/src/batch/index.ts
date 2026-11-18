// Batch domain — cancellation state + live batch registry.
export {
  batchProgress,
  cancelBatch,
  clearBatchRecord,
  clearBatchRecords,
  createBatchRecord,
  getBatchRecord,
  isBatchRecordCancelled,
} from "./registry";
export type { BatchProgress, BatchRecord } from "./registry";
export {
  clearBatchCancelled,
  isBatchCancelled,
  markBatchCancelled,
} from "./state";
