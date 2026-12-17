// Out-of-band workflow commands: signal, cancel, rerun.
//
// Split from runtime.ts to keep each file inside the size budget; the client
// they address is still the one runtime.ts initializes.

import type { OwRunRecord } from "../engine";

import { getWorkflowsClient } from "./runtime";
import type { SendSignalOptions } from "./runtime";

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
