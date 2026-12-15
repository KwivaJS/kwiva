// defineListener — named listener units for domain events (Laravel's listener
// classes + `ShouldQueue`, Kwiva-idiomatic).
//
// The const declaration IS the listener identity; const names end in
// `Listener`. A listener is inert until the framework mounts it from
// `src/app/listeners/` (or an explicit `events.discover` path) at boot. Mounting
// supplies the AppContext so handlers can use app services without an ambient
// bridge. `shouldHandle` gates delivery, `failed` observes errors, and
// `queue` dispatches through the injected queue driver when present.

import {
  afterResponse,
  createLogger,
  KwivaError,
  retryDelay,
  type AppContext,
  type Logger,
} from "@kwiva/core";

import type { EventBus, MountableListener } from "../bus";
import { runAfterCommit } from "../bus/transaction";
import type { KwivaEvent } from "../event/define-event";
import type { EventEnvelope } from "../event/envelope";
import { getEventInboxStore } from "../outbox/inbox-runtime";

import {
  getListenerQueueDriver,
  listenerRetryPolicy,
  type ListenerQueue,
} from "./queue-driver";

/** Context handed to a listener handler (Kwiva's service-locator seam). */
export interface ListenerContext<T extends Record<string, unknown>> {
  readonly name: string;
  readonly event: KwivaEvent<T> | undefined;
  readonly ctx?: AppContext;
  readonly logger: Logger;
  readonly bus?: EventBus;
  readonly attempt: number;
  /** Catalog name when invoked through a wildcard pattern. */
  readonly source?: string;
  /** Identity and metadata of the emission, when bus-driven. */
  readonly envelope?: EventEnvelope<T>;
  /** Aborted when the listener exceeds its `timeoutMs`. */
  readonly signal?: AbortSignal;
}

/** Options accepted by `defineListener`. */
export interface DefineListenerOptions<T extends Record<string, unknown>> {
  /** Event(s), catalog name(s), or `*` patterns this listener handles. */
  readonly on: KwivaEvent<T> | string | ReadonlyArray<KwivaEvent<T> | string>;
  /** Handle one emitted payload; the context is additive. */
  readonly handle: (data: T, context: ListenerContext<T>) => unknown;
  /** Observe a handle failure (still surfaces from `emit`). */
  readonly failed?: (
    data: T,
    error: unknown,
    context: ListenerContext<T>
  ) => void | Promise<void>;
  /** Gate delivery per payload (`false` skips `handle`). */
  readonly shouldHandle?: (
    data: T,
    context: ListenerContext<T>
  ) => boolean | Promise<boolean>;
  /**
   * Defer delivery through the injected jobs queue driver. Without a driver
   * the listener runs once in-process after the response and logs a warning:
   * retries and durability require the driver.
   */
  readonly queue?: ListenerQueue;
  /**
   * Deduplicate deliveries by envelope id through the event inbox. Requires an
   * envelope (bus-driven emissions); direct `emit(data)` calls have none and
   * are never deduplicated.
   */
  readonly idempotency?: "event";
  /** Higher priority runs first. */
  readonly priority?: number;
  /** Handle only the first matching emission. */
  readonly once?: boolean;
  /**
   * Maximum time the handler may run. On expiry the context signal aborts and
   * the delivery rejects; the handler promise is abandoned, not forcibly
   * stopped.
   */
  readonly timeoutMs?: number;
  /** Hold delivery until the injected transaction hook reports a commit. */
  readonly afterCommit?: boolean;
}

/** A listener declared by `defineListener`. */
export interface KwivaListener<
  T extends Record<string, unknown>,
> extends MountableListener {
  /** The first concrete event, when one was declared. */
  readonly event: KwivaEvent<T> | undefined;
  readonly queue: ListenerQueue | undefined;
  /** Const name assigned at mount. */
  readonly name: string;
  readonly attached: boolean;
  readonly context: ListenerContext<T>;
  run(data: T, overrides?: Partial<ListenerContext<T>>): Promise<void>;
  unsubscribe(): void;
}

interface ListenerState<T extends Record<string, unknown>> {
  name: string;
  offs: Array<() => void>;
  attached: boolean;
  warned: boolean;
  context: ListenerContext<T>;
}

type RunFn<T extends Record<string, unknown>> = (
  data: T,
  overrides?: Partial<ListenerContext<T>>
) => Promise<void>;

type DeliverFn<T extends Record<string, unknown>> = (
  data: T,
  context: ListenerContext<T>
) => Promise<void> | void;

interface Runtime<T extends Record<string, unknown>> {
  readonly options: DefineListenerOptions<T>;
  readonly targets: ReadonlyArray<KwivaEvent<T> | string>;
  readonly firstEvent: KwivaEvent<T> | undefined;
  readonly state: ListenerState<T>;
}

const logger = createLogger({ level: "warn" });

/**
 * Document the degraded fallback once per listener: without a jobs driver the
 * queued listener runs in-process and is not retried or durable.
 */
function warnInProcessFallback(state: {
  name: string;
  warned: boolean;
}): void {
  if (state.warned) return;
  state.warned = true;
  logger.warn(
    "Queued listener has no queue driver installed; running in-process without retries",
    { listener: state.name }
  );
}

/** Race `task` against a timer that aborts `controller`. */
function withTimeout<T>(
  task: Promise<T>,
  timeoutMs: number | undefined,
  controller: AbortController
): Promise<T> {
  if (timeoutMs === undefined) return task;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const error = new KwivaError(
        "INTERNAL",
        `listener timed out after ${String(timeoutMs)}ms`
      );
      controller.abort(error);
      reject(error);
    }, timeoutMs);
    task.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function makeRun<T extends Record<string, unknown>>(rt: Runtime<T>): RunFn<T> {
  return async (data, overrides) => {
    const controller = new AbortController();
    const context = {
      ...rt.state.context,
      ...overrides,
      signal: controller.signal,
    };
    const gate = rt.options.shouldHandle;
    if (gate !== undefined && !(await gate(data, context))) return;
    const inbox =
      rt.options.idempotency === "event" && context.envelope !== undefined
        ? getEventInboxStore()
        : undefined;
    const eventId = context.envelope?.id;
    if (inbox !== undefined && eventId !== undefined) {
      const fresh = await inbox.begin(context.name, eventId);
      if (!fresh) return;
    }
    try {
      await withTimeout(
        Promise.resolve().then(() => rt.options.handle(data, context)),
        rt.options.timeoutMs,
        controller
      );
      if (inbox !== undefined && eventId !== undefined) {
        await inbox.complete(context.name, eventId);
      }
    } catch (error) {
      if (inbox !== undefined && eventId !== undefined) {
        await inbox.fail(
          context.name,
          eventId,
          error instanceof Error ? error.message : String(error)
        );
      }
      if (rt.options.failed !== undefined) {
        await rt.options.failed(data, error, context);
      }
      throw error;
    }
  };
}

function makeDeliver<T extends Record<string, unknown>>(
  rt: Runtime<T>,
  run: RunFn<T>
): DeliverFn<T> {
  return (data, context) => {
    const execute = () => run(data, context);
    const { options, state } = rt;
    if (
      options.afterCommit &&
      runAfterCommit(execute, state.context.bus?.transactionHook)
    ) {
      return;
    }
    const queue = options.queue;
    if (queue === undefined) return execute();
    const driver = getListenerQueueDriver();
    if (driver !== undefined) {
      // Return the driver's promise so the emit pipeline awaits (and surfaces)
      // a failed enqueue instead of leaving an unhandled rejection.
      const retry = listenerRetryPolicy(queue);
      return Promise.resolve(
        driver({
          name: state.name,
          eventName: context.source ?? state.name,
          payload: data as Record<string, unknown>,
          ...(context.envelope === undefined
            ? {}
            : { envelope: context.envelope as EventEnvelope }),
          queue,
          attempt: 1,
          retry,
          delayFor: (attempt: number) => retryDelay(retry, attempt),
          run: execute,
        })
      );
    }
    // No jobs runtime: best-effort in-process delivery, exactly once. The
    // private retry loop was removed so retries have one owner (jobs).
    warnInProcessFallback(state);
    afterResponse(() => run(data, context));
  };
}

function makeUnsubscribe<T extends Record<string, unknown>>(
  rt: Runtime<T>
): () => void {
  return () => {
    for (const off of rt.state.offs) off();
    rt.state.offs.length = 0;
    rt.state.attached = false;
  };
}

function attachTarget<T extends Record<string, unknown>>(
  rt: Runtime<T>,
  deliver: DeliverFn<T>,
  bus: EventBus,
  target: KwivaEvent<T> | string,
  name: string
): void {
  const { options, state } = rt;
  if (typeof target === "string") {
    const handle = { off: (): void => {} };
    handle.off = bus.onPattern(target, (source, payload, envelope) => {
      const context: ListenerContext<T> = {
        ...state.context,
        source,
        attempt: 1,
        ...(envelope === undefined
          ? {}
          : { envelope: envelope as EventEnvelope<T> }),
      };
      const result = deliver(payload as T, context);
      if (options.once === true) handle.off();
      return result;
    });
    state.offs.push(handle.off);
    return;
  }
  if (options.once === true) {
    const handle = { off: (): void => {} };
    handle.off = target.on(
      name,
      (data, envelope) => {
        const result = deliver(data, {
          ...state.context,
          ...(envelope === undefined ? {} : { envelope }),
        });
        handle.off();
        return result;
      },
      { priority: options.priority }
    );
    state.offs.push(handle.off);
    return;
  }
  state.offs.push(
    target.on(
      name,
      (data, envelope) =>
        deliver(data, {
          ...state.context,
          ...(envelope === undefined ? {} : { envelope }),
        }),
      { priority: options.priority }
    )
  );
}

function makeAttach<T extends Record<string, unknown>>(
  rt: Runtime<T>,
  deliver: DeliverFn<T>,
  unsubscribe: () => void
): KwivaListener<T>["attach"] {
  return (bus, mount) => {
    if (rt.state.attached) return unsubscribe;
    rt.state.attached = true;
    rt.state.name = mount.name;
    rt.state.context = {
      name: mount.name,
      event: rt.firstEvent,
      ctx: mount.ctx,
      logger: mount.ctx.logger,
      bus,
      attempt: 1,
    };
    for (const target of rt.targets) {
      attachTarget(rt, deliver, bus, target, mount.name);
    }
    return unsubscribe;
  };
}

/** Declare a listener. Const name (ending in `Listener`) is its identity. */
export function defineListener<T extends Record<string, unknown>>(
  options: DefineListenerOptions<T>
): KwivaListener<T> {
  const raw = options.on;
  const targets: ReadonlyArray<KwivaEvent<T> | string> = Array.isArray(raw)
    ? raw
    : [raw as KwivaEvent<T> | string];
  const firstEvent = targets.find(
    (target): target is KwivaEvent<T> => typeof target !== "string"
  );
  const state: ListenerState<T> = {
    name: "listener",
    offs: [],
    attached: false,
    warned: false,
    context: {
      name: "listener",
      event: firstEvent,
      logger: createLogger({ level: "error" }),
      attempt: 1,
    },
  };
  const rt: Runtime<T> = { options, targets, firstEvent, state };
  const run = makeRun(rt);
  const deliver = makeDeliver(rt, run);
  const unsubscribe = makeUnsubscribe(rt);
  const attach = makeAttach(rt, deliver, unsubscribe);

  return {
    event: firstEvent,
    queue: options.queue,
    get name() {
      return state.name;
    },
    get attached() {
      return state.attached;
    },
    get context() {
      return state.context;
    },
    run,
    attach,
    unsubscribe,
  };
}
