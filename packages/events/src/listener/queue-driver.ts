// Listener queue contract — the queue backend is injected by the host so
// `@kwiva/events` never depends on `@kwiva/jobs`. Without a driver, `queue`
// keeps the in-process `afterResponse` delivery used before discovery.

/** Deferred-delivery metadata for one listener. */
export interface ListenerQueue {
  /** Delivery attempts before giving up. */
  tries?: number;
  /** Delay strategy between attempts. */
  backoff?: "fixed" | "exponential";
  /** Defer delivery by this many milliseconds. */
  delayMs?: number;
  /** Queue name passed to the injected driver. */
  queue?: string;
  /** Connection name passed to the injected driver. */
  connection?: string;
  /** Ask the driver to deduplicate in-flight jobs. */
  unique?: boolean;
}

/** What the injected driver receives for one queued listener delivery. */
export interface QueuedListenerJob {
  readonly name: string;
  readonly eventName: string;
  readonly payload: Record<string, unknown>;
  readonly queue: ListenerQueue;
  readonly attempt: number;
  /** Local execution handle (used by in-process drivers and tests). */
  run(): Promise<void>;
}

export type ListenerQueueDriver = (
  job: QueuedListenerJob
) => void | Promise<void>;

let driver: ListenerQueueDriver | undefined;

/** Install or clear the process-wide listener queue driver. */
export function setListenerQueueDriver(next?: ListenerQueueDriver): void {
  driver = next;
}

/** The installed driver, if any. */
export function getListenerQueueDriver(): ListenerQueueDriver | undefined {
  return driver;
}
