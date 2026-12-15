// Durable bridge for queued event listeners.
//
// Each mounted listener with a `queue` policy gets its own job definition, so
// the listener's retries, backoff and queue name are the job's. The injected
// listener driver then dispatches that job instead of running in-process.
//
// Composition happens when a worker starts (not at import time), because it
// needs both the mounted listeners and a queue engine.

import {
  getEventBus,
  getListenerQueueDriver,
  getMountedListener,
  listMountedListeners,
  setListenerQueueDriver,
  type MountedListener,
} from "@kwiva/events";
import {
  defineJob,
  dispatch,
  type AnyJob,
  type Job,
  type QueueEngine,
} from "@kwiva/jobs";

/** Serializable payload of a listener job. */
export interface ListenerJobPayload {
  readonly listener: string;
  readonly eventName: string;
  readonly payload: Record<string, unknown>;
  readonly envelope?: unknown;
}

function envelopeId(envelope: unknown): string | undefined {
  if (typeof envelope !== "object" || envelope === null) return undefined;
  const id = (envelope as { id?: unknown }).id;
  return typeof id === "string" && id.length > 0 ? id : undefined;
}

/** Build the durable job definition for one queued listener. */
export function defineListenerJob(
  listener: MountedListener
): Job<ListenerJobPayload> {
  const queue = listener.queue ?? {};
  return defineJob({
    queue: queue.queue ?? "default",
    tries: queue.tries ?? 1,
    backoff: queue.backoff ?? "exponential",
    backoffMs: queue.delayMs ?? 1_000,
    maxBackoffMs: queue.maxDelayMs ?? 30_000,
    jitter: queue.jitter ?? false,
    ...(queue.unique === true
      ? {
          unique: {
            key: (payload: ListenerJobPayload) =>
              `${payload.eventName}:${envelopeId(payload.envelope) ?? payload.listener}`,
          },
        }
      : {}),
    handler: async (payload: ListenerJobPayload) => {
      const target = getMountedListener(getEventBus(), payload.listener);
      if (target === undefined) {
        throw new Error(
          `queued listener "${payload.listener}" is not mounted`
        );
      }
      await target.run(payload.payload, {
        source: payload.eventName,
        ...(payload.envelope === undefined
          ? {}
          : { envelope: payload.envelope }),
      });
    },
  });
}

/** Installed listener bridge: the job map plus a restore handle. */
export interface ListenerJobs {
  readonly jobs: ReadonlyMap<string, Job<ListenerJobPayload>>;
  stop(): void;
}

/**
 * Register one durable job per queued listener and install the listener
 * driver. Restores the previous driver on `stop()`. Safe when no listeners are
 * queued (installs nothing).
 */
export function composeListenerJobs(engine: QueueEngine): ListenerJobs {
  const jobs = new Map<string, Job<ListenerJobPayload>>();
  for (const listener of listMountedListeners(getEventBus())) {
    if (listener.queue === undefined) continue;
    const job = defineListenerJob(listener);
    jobs.set(listener.name, job);
    const register = (
      engine as Partial<{ registerJob(key: string, job: AnyJob): void }>
    ).registerJob;
    if (register !== undefined) {
      register.call(engine, `listener:${listener.name}`, job);
    }
  }

  const previous = getListenerQueueDriver();
  if (jobs.size > 0) {
    setListenerQueueDriver((queued) => {
      const job = jobs.get(queued.name);
      if (job === undefined) {
        throw new Error(
          `no durable job for queued listener "${queued.name}"`
        );
      }
      return dispatch(
        job,
        {
          listener: queued.name,
          eventName: queued.eventName,
          payload: queued.payload,
          ...(queued.envelope === undefined
            ? {}
            : { envelope: queued.envelope }),
        } satisfies ListenerJobPayload,
        { queue: queued.queue.queue, engine }
      ).then(() => undefined);
    });
  }

  let active = true;
  return {
    jobs,
    stop(): void {
      if (!active) return;
      active = false;
      setListenerQueueDriver(previous);
    },
  };
}
