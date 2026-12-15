// Long-running loops for the CLI entry points (`kwiva dev`, `kwiva serve`).
//
// Boot composes the app and installs the engines; this module owns polling:
// the cron scheduler, the queue worker, and (in development) the durable
// workflow worker. Tests never call it, so no timers leak into test runs.

import {
  createLogger,
  type ConfigDefinition,
  type JobsRuntimeLike,
  type UnitRegistry,
} from "@kwiva/core";
import {
  createJobRuntime,
  getDefaultEngine,
  getOutboxStore,
  startScheduler,
  startWorker as startJobsWorker,
  type QueueEngine,
  type SchedulerStore,
  type Task,
} from "@kwiva/jobs";
import {
  getWorkflowsRuntime,
  hasWorkflowsRuntime,
  startWorker as startWorkflowWorker,
} from "@kwiva/workflows";

import { composeListenerJobs } from "./listener-jobs";

/** Which loops to start for this entry point. */
export interface AppRuntimeOptions {
  /** Cron scheduler + queue worker (default `true`). */
  readonly jobs?: boolean;
  /** Durable workflow worker (default `false`; `kwiva dev` enables it). */
  readonly workflowWorker?: boolean;
  /** App-composed job runtime (from `defineApp({ jobs: { runtime } })`). */
  readonly jobsRuntime?: JobsRuntimeLike;
}

/** Started loops with one stop function (reverse order). */
export interface AppRuntime {
  readonly enabled: boolean;
  stop(): Promise<void>;
}

const DISABLED: AppRuntime = {
  enabled: false,
  stop: async () => undefined,
};

interface JobsSection {
  readonly concurrency?: number;
  readonly defaultQueue?: string;
  readonly outboxRelayMs?: number;
  readonly scheduler?: {
    readonly enabled?: boolean;
    readonly tickMs?: number;
    readonly timezone?: string;
  };
}

function tasksOf(registry: UnitRegistry): Task[] {
  return registry.tasks.flatMap(({ unit }) =>
    typeof unit === "object" &&
    unit !== null &&
    (unit as { kind?: unknown }).kind === "task"
      ? [unit as Task]
      : []
  );
}

/**
 * Relay the durable outbox on the configured interval. A composed runtime
 * brings its own store; otherwise the process outbox store is used.
 */
function startOutboxRelay(
  jobs: JobsSection | undefined,
  jobsRuntime: JobsRuntimeLike | undefined,
  engine: QueueEngine
): ReturnType<typeof setInterval> | undefined {
  const relayMs = jobs?.outboxRelayMs;
  if (relayMs === undefined) return undefined;
  const relayLogger = createLogger().child({ scope: "jobs-outbox" });
  const relay =
    jobsRuntime ??
    createJobRuntime({
      engine,
      outboxStore: getOutboxStore(),
      logger: relayLogger,
    });
  const timer = setInterval(() => {
    void relay.drainOutbox().catch((err: unknown) => {
      relayLogger.error("outbox relay failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, relayMs);
  const withUnref = timer as unknown as { unref?: () => void };
  if (typeof withUnref.unref === "function") withUnref.unref();
  return timer;
}

/** Start the scheduler and queue worker; returns their stops. */
function startJobs(
  config: ConfigDefinition,
  registry: UnitRegistry,
  jobsRuntime?: JobsRuntimeLike
): Array<() => Promise<void> | void> {
  const jobs = config["jobs"] as JobsSection | undefined;
  const schedulerConfig = jobs?.scheduler;
  const tasks = tasksOf(registry);
  const engine =
    jobsRuntime === undefined
      ? getDefaultEngine()
      : (jobsRuntime.engine as QueueEngine);
  // Durable listener jobs must exist before the worker leases anything.
  const listenerJobs = composeListenerJobs(engine);
  const schedulerStore = jobsRuntime?.schedulerStore as
    | SchedulerStore
    | undefined;
  const scheduler =
    schedulerConfig?.enabled === false || tasks.length === 0
      ? undefined
      : startScheduler({
          tasks,
          engine,
          ...(schedulerStore === undefined ? {} : { store: schedulerStore }),
          ...(schedulerConfig?.tickMs !== undefined
            ? { tickMs: schedulerConfig.tickMs }
            : {}),
          ...(schedulerConfig?.timezone !== undefined
            ? { timeZone: schedulerConfig.timezone }
            : {}),
        });
  const queues = [
    ...new Set(
      ["default", "mail", "search", jobs?.defaultQueue].filter(
        (queue): queue is string => typeof queue === "string" && queue !== ""
      )
    ),
  ];
  const worker: { stop(): Promise<void> } =
    jobsRuntime === undefined
      ? startJobsWorker({
          queues,
          concurrency: jobs?.concurrency ?? 4,
        })
      : jobsRuntime.startWorker({
          queues,
          concurrency: jobs?.concurrency ?? 4,
        });

  const relayTimer = startOutboxRelay(jobs, jobsRuntime, engine);

  return [
    () => {
      if (relayTimer !== undefined) clearInterval(relayTimer);
    },
    () => scheduler?.stop(),
    () => worker.stop(),
    () => listenerJobs.stop(),
  ];
}

/** Start one workflow worker when the runtime has registered definitions. */
async function startWorkflowLoop(): Promise<(() => Promise<void>) | undefined> {
  if (!hasWorkflowsRuntime()) return undefined;
  if (getWorkflowsRuntime().definitions.size === 0) return undefined;
  const handle = await startWorkflowWorker();
  return () => handle.stop();
}

/**
 * Start the loops for one CLI entry point. Call `stop()` before the app's
 * coordinated shutdown so workers drain before the database closes.
 */
export async function startAppRuntime(
  config: ConfigDefinition,
  registry: UnitRegistry,
  options: AppRuntimeOptions = {}
): Promise<AppRuntime> {
  const stops: Array<() => Promise<void> | void> = [];
  if (options.jobs !== false) {
    stops.push(...startJobs(config, registry, options.jobsRuntime));
  }
  if (options.workflowWorker === true) {
    const stopWorkflows = await startWorkflowLoop();
    if (stopWorkflows !== undefined) stops.push(stopWorkflows);
  }
  if (stops.length === 0) return DISABLED;
  return {
    enabled: true,
    stop: async () => {
      for (const stop of [...stops].reverse()) await stop();
    },
  };
}
