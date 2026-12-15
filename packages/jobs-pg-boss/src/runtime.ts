// Composed pg-boss job runtime.
//
// One call builds the durable engine plus every SQL-backed driver on the same
// connection (outbox, failed jobs, scheduler state, throttle windows) and
// returns a JobRuntime the boot seam can start. The throttle store is installed
// process-wide because `throttle()` captures its store at definition time.

import {
  createJobRuntime,
  setThrottleStore,
  type AnyJob,
  type JobRuntime,
  type SchedulerStore,
} from "@kwiva/jobs";

import {
  createPgBossQueue,
  type PgBossLike,
  type PGliteLike,
} from "./engine";
import { createPgBossFailedRegistry } from "./failed-registry";
import { createPgBossOutboxStore } from "./outbox";
import { createPgBossSchedulerStore } from "./scheduler-store";
import { createPgBossThrottleStore } from "./throttle-store";

/** Inputs for the composed runtime. */
export interface PgBossJobRuntimeOptions {
  readonly connectionString?: string;
  readonly pglite?: PGliteLike;
  /** Injected pg-boss client (tests); ownership stays with the caller. */
  readonly boss?: PgBossLike;
  /** Queues created at start (default `default`). */
  readonly queues?: readonly string[];
  /** Job definitions by stable key (durable envelopes reference these). */
  readonly jobs?: Readonly<Record<string, AnyJob>>;
  /** Key for job payload encryption (omitted keeps encryption off). */
  readonly cipherKey?: string;
  /** Install the SQL throttle store process-wide (default `true`). */
  readonly installThrottleStore?: boolean;
}

/** A JobRuntime with the shared scheduler state attached. */
export interface PgBossJobRuntime extends JobRuntime {
  readonly schedulerStore: SchedulerStore;
}

/** Build, start and return the durable pg-boss job runtime. */
export async function createPgBossJobRuntime(
  options: PgBossJobRuntimeOptions = {}
): Promise<PgBossJobRuntime> {
  const engine = createPgBossQueue({
    ...(options.connectionString === undefined
      ? {}
      : { connectionString: options.connectionString }),
    ...(options.pglite === undefined ? {} : { pglite: options.pglite }),
    ...(options.boss === undefined ? {} : { boss: options.boss }),
    ...(options.queues === undefined ? {} : { queues: options.queues }),
    ...(options.jobs === undefined ? {} : { jobs: options.jobs }),
  });
  await engine.start();

  const jobs = options.jobs ?? {};
  const outboxStore = createPgBossOutboxStore({ boss: engine.boss, jobs });
  const failedRegistry = createPgBossFailedRegistry({
    boss: engine.boss,
    jobs,
  });
  const schedulerStore = createPgBossSchedulerStore({ boss: engine.boss });
  if (options.installThrottleStore !== false) {
    setThrottleStore(createPgBossThrottleStore({ boss: engine.boss }));
  }

  const runtime = createJobRuntime({
    engine,
    outboxStore,
    failedRegistry,
    ...(options.cipherKey === undefined
      ? {}
      : { cipherKey: options.cipherKey }),
  });
  return Object.assign(runtime, { schedulerStore });
}
