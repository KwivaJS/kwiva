// `kwiva workflows:work` — run the durable workflow worker. The engine stays
// in @kwiva/workflows; this command only loads config and wires discovery.

import {
  createLogger,
  discoverAppKind,
  KwivaError,
  type CommandIO,
} from "@kwiva/core";
import { configureDatabase, getPglite } from "@kwiva/data";
import {
  initWorkflows,
  isWorkflowDefinition,
  registerWorkflows,
  resetWorkflows,
  startWorker,
  tenantOf,
  type WorkflowRuntime,
} from "@kwiva/workflows";

import { createOutput } from "../io/output";
import { loadAppConfig } from "../server/config-sections";

export interface WorkflowsWorkOptions {
  readonly concurrency?: number;
  readonly io?: CommandIO;
}

export type WorkflowRunStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "canceled";

export interface WorkflowsInspectOptions {
  readonly id?: string;
  readonly name?: string;
  readonly status?: WorkflowRunStatus;
  /** Filter runs by `input.tenantId` (visibility only, not authorization). */
  readonly tenant?: string;
  readonly limit?: number;
  readonly json?: boolean;
  readonly io?: CommandIO;
}

/** Print one run with its step attempts. */
async function printRunDetails(
  runtime: WorkflowRuntime,
  id: string,
  io: CommandIO,
  json: boolean
): Promise<void> {
  const run = await runtime.backend.getWorkflowRun({ workflowRunId: id });
  if (run === null) {
    throw new KwivaError("NOT_FOUND", `workflow run ${id} not found`);
  }
  const steps = await runtime.backend.listStepAttempts({
    workflowRunId: id,
    limit: 100,
  });
  if (json) {
    io.json({ run, steps: steps.data });
    return;
  }
  io.table(
    ["Field", "Value"],
    [
      ["id", run.id],
      ["workflow", run.workflowName],
      ["version", run.version ?? "-"],
      ["status", run.status],
      ["attempts", String(run.attempts)],
      ["created", run.createdAt.toISOString()],
      ["started", run.startedAt?.toISOString() ?? "-"],
      ["finished", run.finishedAt?.toISOString() ?? "-"],
      [
        "error",
        run.error === null || run.error === undefined
          ? "-"
          : JSON.stringify(run.error),
      ],
    ]
  );
  io.table(
    ["Step", "Kind", "Status", "Started", "Finished"],
    steps.data.map((step) => [
      step.stepName,
      step.kind,
      step.status,
      step.startedAt?.toISOString() ?? "-",
      step.finishedAt?.toISOString() ?? "-",
    ])
  );
}

/** Print a page of runs filtered by name/status. */
async function printRunList(
  runtime: WorkflowRuntime,
  io: CommandIO,
  options: WorkflowsInspectOptions
): Promise<void> {
  const page = await runtime.backend.listWorkflowRuns({
    ...(options.name === undefined ? {} : { workflowName: options.name }),
    ...(options.status === undefined ? {} : { status: options.status }),
    limit: options.limit ?? 20,
  });
  // Tenant lives in the workflow input; the backend cannot filter it, so this
  // is a best-effort filter over the fetched page (visibility, not a boundary).
  const runs =
    options.tenant === undefined
      ? page.data
      : page.data.filter((run) => tenantOf(run.input) === options.tenant);
  if (options.json === true) {
    io.json(runs);
    return;
  }
  io.table(
    ["Id", "Workflow", "Version", "Status", "Created"],
    runs.map((run) => [
      run.id,
      run.workflowName,
      run.version ?? "-",
      run.status,
      run.createdAt.toISOString(),
    ])
  );
}

/** Boot the workflow backend just long enough to read run/step history. */
export async function workflowsInspectCommand(
  root: string,
  options: WorkflowsInspectOptions = {}
): Promise<void> {
  const io = options.io ?? createOutput();
  const config = await loadAppConfig(root);
  if (config["workflows"] === undefined) {
    throw new KwivaError(
      "BAD_REQUEST",
      "workflows: add src/config/workflows.ts (Postgres URL or the pglite backend)"
    );
  }
  const database = config["database"];
  if (database !== undefined) configureDatabase(database as never);
  const pglite = getPglite();
  const runtime = await initWorkflows(config["workflows"], {
    logger: createLogger(),
    ...(pglite === undefined ? {} : { pglite }),
  });
  try {
    if (options.id !== undefined) {
      await printRunDetails(runtime, options.id, io, options.json === true);
    } else {
      await printRunList(runtime, io, options);
    }
  } finally {
    await resetWorkflows();
  }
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
      "workflows: add src/config/workflows.ts (Postgres URL or the pglite backend)"
    );
  }
  const database = config["database"];
  if (database !== undefined) configureDatabase(database as never);
  const pglite = getPglite();
  const runtime = await initWorkflows(config["workflows"], {
    logger: createLogger(),
    ...(pglite === undefined ? {} : { pglite }),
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
