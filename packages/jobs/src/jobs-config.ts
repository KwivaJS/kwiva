// JobsConfig — the `src/config/jobs.ts` section type (M6, batch 6.3).
//
// Hand-written validator (throws `TypeError`). Valibot is NOT imported:
// the engine seal restricts it to core/http/client.
//
// Loader seam contract (owned by `@kwiva/core`, parallel track — do not
// touch the loader here); end-to-end seam coverage happens at the joint gate:
//   await loadConfig(dir, root, env, { jobs: validateJobsConfig })
// Validators run per present section after env overrides. This module is
// tested standalone against good/bad shapes.

/** Scheduler subsection of the jobs config. */
export interface SchedulerConfig {
  readonly enabled?: boolean;
  readonly tickMs?: number;
  /** IANA zone for cron evaluation (default: local time). */
  readonly timezone?: string;
}

/** One named connection (queue drain defaults). */
export interface ConnectionConfig {
  /** Drain priority for the queue (higher runs first; default `0`). */
  readonly priority?: number;
}

/** The `jobs` config section (`src/config/jobs.ts`). */
export interface JobsConfig {
  readonly driver: "memory";
  readonly defaultQueue?: string;
  readonly concurrency?: number;
  readonly scheduler?: SchedulerConfig;
  /**
   * Per-queue drain priorities, keyed by queue name. Boot wires these via
   * `setConnectionPriorities`; `dispatch` falls back to them when neither
   * the call nor the job sets a priority.
   */
  readonly connections?: Record<string, ConnectionConfig>;
}

/** Defaults applied when no `jobs.ts` section exists. */
export function defaultJobsConfig(): JobsConfig {
  return { driver: "memory" };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validate a `jobs` config section. Tolerates `undefined` (absent section);
 * throws `TypeError` on any other malformed shape. Unknown keys are ignored
 * (additive-only evolution).
 */
export function validateJobsConfig(section: unknown): void {
  if (section === undefined) return;
  if (!isRecord(section)) {
    throw new TypeError("config.jobs must be an object");
  }
  if (section["driver"] !== "memory") {
    throw new TypeError(
      `config.jobs.driver must be "memory", got ${String(section["driver"])}`
    );
  }
  if (
    section["defaultQueue"] !== undefined &&
    typeof section["defaultQueue"] !== "string"
  ) {
    throw new TypeError("config.jobs.defaultQueue must be a string");
  }
  if (
    section["concurrency"] !== undefined &&
    (!Number.isInteger(section["concurrency"] as number) ||
      (section["concurrency"] as number) < 1)
  ) {
    throw new TypeError("config.jobs.concurrency must be an integer >= 1");
  }
  if (section["scheduler"] !== undefined) {
    const scheduler = section["scheduler"];
    if (!isRecord(scheduler)) {
      throw new TypeError("config.jobs.scheduler must be an object");
    }
    if (
      scheduler["enabled"] !== undefined &&
      typeof scheduler["enabled"] !== "boolean"
    ) {
      throw new TypeError("config.jobs.scheduler.enabled must be a boolean");
    }
    if (
      scheduler["tickMs"] !== undefined &&
      (!Number.isInteger(scheduler["tickMs"] as number) ||
        (scheduler["tickMs"] as number) < 1)
    ) {
      throw new TypeError(
        "config.jobs.scheduler.tickMs must be an integer >= 1"
      );
    }
    if (
      scheduler["timezone"] !== undefined &&
      typeof scheduler["timezone"] !== "string"
    ) {
      throw new TypeError("config.jobs.scheduler.timezone must be a string");
    }
  }
  if (section["connections"] !== undefined) {
    const connections = section["connections"];
    if (!isRecord(connections)) {
      throw new TypeError("config.jobs.connections must be an object");
    }
    for (const [name, connection] of Object.entries(connections)) {
      if (!isRecord(connection)) {
        throw new TypeError(
          `config.jobs.connections["${name}"] must be an object`
        );
      }
      if (
        connection["priority"] !== undefined &&
        (typeof connection["priority"] !== "number" ||
          !Number.isFinite(connection["priority"] as number))
      ) {
        throw new TypeError(
          `config.jobs.connections["${name}"].priority must be a finite number`
        );
      }
    }
  }
}
