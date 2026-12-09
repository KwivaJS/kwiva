// `kwiva workflows:work` — run the durable workflow worker. The engine stays
// in @kwiva/workflows; this command only loads config and wires discovery.

import {
  createLogger,
  discoverAppKind,
  KwivaError,
  type CommandIO,
} from "@kwiva/core";
import {
  initWorkflows,
  isWorkflowDefinition,
  registerWorkflows,
  resetWorkflows,
  startWorker,
} from "@kwiva/workflows";

import { createOutput } from "../io/output";
import { loadAppConfig } from "../server/config-sections";

export interface WorkflowsWorkOptions {
  readonly concurrency?: number;
  readonly io?: CommandIO;
}

function waitForStop(): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      process.off("SIGINT", done);
      process.off("SIGTERM", done);
      resolve();
    };
    process.once("SIGINT", done);
    process.once("SIGTERM", done);
  });
}

/** Boot the app, register discovered workflows, and poll until signalled. */
export async function workflowsWorkCommand(
  root: string,
  options: WorkflowsWorkOptions = {}
): Promise<void> {
  const io = options.io ?? createOutput();
  const config = await loadAppConfig(root);
  if (config["workflows"] === undefined) {
    throw new KwivaError(
      "BAD_REQUEST",
      "workflows: add src/config/workflows.ts with a postgres url"
    );
  }
  const runtime = await initWorkflows(config["workflows"], {
    logger: createLogger(),
  });
  const units = await discoverAppKind(root, "workflows");
  const definitions = units
    .map((unit) => unit.unit)
    .filter(isWorkflowDefinition);
  io.success(`registered ${registerWorkflows(definitions)} workflow(s)`);
  const handle = await startWorker(
    options.concurrency === undefined
      ? {}
      : { concurrency: options.concurrency }
  );
  io.success(
    `workflow worker started (${runtime.config.worker.concurrency} slots)`
  );
  await waitForStop();
  await handle.stop();
  await resetWorkflows();
  io.info("workflow worker stopped");
}
