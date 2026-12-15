// Long-running loops for the CLI entry points (`kwiva dev`, `kwiva serve`).
//
// Boot composes the app and installs the engines; this module owns polling:
// the cron scheduler, the queue worker, and (in development) the durable
// workflow worker. Tests never call it, so no timers leak into test runs.

import {
  createLogger,
  type ConfigDefinition,
  type UnitRegistry,
} from "@kwiva/core";
import {
  createJobRuntime,
  getDefaultEngine,
  getOutboxStore,
  startScheduler,
  startWorker as startJobsWorker,
  type Task,
  type WorkerHandle,
} from "@kwiva/jobs";
import {
  getWorkflowsRuntime,
  hasWorkflowsRuntime,
  startWorker as startWorkflowWorker,
} from "@kwiva/workflows";

/** Which loops to start for this entry point. */
export interface AppRuntimeOptions {
  /** Cron scheduler + queue worker (default `true`). */
  readonly jobs?: boolean;
  /** Durable workflow worker (default `false`; `kwiva dev` enables it). */
  readonly workflowWorker?: boolean;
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

/** Start the scheduler and queue worker; returns their stops. */
function startJobs(
  config: ConfigDefinition,
  registry: UnitRegistry
): Array<() => Promise<void> | void> {
  const jobs = config["jobs"] as JobsSection | undefined;
  const schedulerConfig = jobs?.scheduler;
  const tasks = tasksOf(registry);
  const scheduler =
    schedulerConfig?.enabled === false || tasks.length === 0
      ? undefined
      : startScheduler({
          tasks,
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
  const worker: WorkerHandle = startJobsWorker({
    queues,
    concurrency: jobs?.concurrency ?? 4,
  });

  // Relay the durable outbox, when configured. The runtime reads the app's
  // installed outbox store; without one it drains a process-private memory
  // store, which is why the interval is opt-in.
  const relayLogger = createLogger().child({ scope: "jobs-outbox" });
  const relay = createJobRuntime({
    engine: getDefaultEngine(),
    outboxStore: getOutboxStore(),
    logger: relayLogger,
  });
  const relayMs = jobs?.outboxRelayMs;
  const relayTimer =
    relayMs === undefined
      ? undefined
      : setInterval(() => {
          void relay.drainOutbox().catch((err: unknown) => {
            relayLogger.error("outbox relay failed", {
              error: err instanceof Error ? err.message : String(err),
            });
          });
        }, relayMs);
  const withUnref = relayTimer as unknown as { unref?: () => void } | undefined;
  if (withUnref !== undefined && typeof withUnref.unref === "function") {
    withUnref.unref();
  }

  return [
    () => {
      if (relayTimer !== undefined) clearInterval(relayTimer);
    },
    () => scheduler?.stop(),
    () => worker.stop(),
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
  if (options.jobs !== false) stops.push(...startJobs(config, registry));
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
