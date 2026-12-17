// Test harness — in-memory backend, no real infrastructure. Client and worker
// share one backend instance. Production state always lives in Postgres.

import {
  defaultWorkflowsConfig,
  type PostgresWorkflowsConfig,
} from "../config";
import type { AnyWorkflowDefinition } from "../definition";
import { createMemoryBackend } from "../engine";
import {
  registerWorkflows,
  startWorker,
  withWorkflowRuntimeScope,
  type WorkerHandle,
  type WorkflowRuntime,
} from "../runtime";

export interface WithWorkflowsOptions {
  readonly config?: Partial<PostgresWorkflowsConfig>;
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
  // The harness always uses the in-memory backend; the config only supplies
  // worker tuning, so a Postgres-shaped default keeps callers type-compatible.
  const config: PostgresWorkflowsConfig = {
    backend: "postgres",
    postgres: {
      ...defaultWorkflowsConfig.postgres,
      url: "postgres://memory",
      ...options.config?.postgres,
    },
    worker: {
      ...defaultWorkflowsConfig.worker,
      ...options.config?.worker,
    },
  };
  return withWorkflowRuntimeScope(
    config,
    { backend: createMemoryBackend() },
    async (runtime) => {
      registerWorkflows(definitions);
      const worker =
        options.autostart === false ? undefined : await startWorker();
      return fn({ runtime, ...(worker === undefined ? {} : { worker }) });
    }
  );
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
