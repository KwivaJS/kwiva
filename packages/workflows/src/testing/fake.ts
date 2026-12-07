// Test harness — in-memory backend, no real infrastructure. Client and worker
// share one backend instance. Production state always lives in Postgres.

import { defaultWorkflowsConfig, type WorkflowsConfig } from "../config";
import type { AnyWorkflowDefinition } from "../definition";
import { createMemoryBackend } from "../engine";
import {
  initWorkflows,
  registerWorkflows,
  resetWorkflows,
  startWorker,
  type WorkerHandle,
  type WorkflowRuntime,
} from "../runtime";

export interface WithWorkflowsOptions {
  readonly config?: Partial<WorkflowsConfig>;
  readonly autostart?: boolean;
}

export interface WorkflowsTestContext {
  readonly runtime: WorkflowRuntime;
  readonly worker?: WorkerHandle;
}

/** Run `fn` against an isolated in-memory workflow runtime. */
export async function withWorkflows<T>(
  definitions: Iterable<AnyWorkflowDefinition>,
  fn: (context: WorkflowsTestContext) => Promise<T>,
  options: WithWorkflowsOptions = {}
): Promise<T> {
  const config: WorkflowsConfig = {
    ...defaultWorkflowsConfig,
    ...options.config,
  };
  const runtime = await initWorkflows(config, {
    backend: createMemoryBackend(),
  });
  registerWorkflows(definitions);
  let worker: WorkerHandle | undefined;
  if (options.autostart !== false) worker = await startWorker();
  try {
    return await fn({ runtime, ...(worker === undefined ? {} : { worker }) });
  } finally {
    await resetWorkflows();
  }
}

/** Drive an explicit worker tick — useful with `autostart: false`. */
export async function tickWorkflows(
  handle: WorkerHandle,
  ticks = 1,
  delayMs = 10
): Promise<void> {
  for (let index = 0; index < ticks; index += 1) {
    await handle.tick();
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
