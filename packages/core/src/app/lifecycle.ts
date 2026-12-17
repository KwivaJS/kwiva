// Application lifecycle state machine (Wave 1 kernel).
//
// One explicit machine for the app instance and its resources:
//   Defined → Created → Booting → Ready → Listening → Closing → Closed
// with Booting → Failed on a boot error and close() allowed from any state.
// Transitions are enforced; close is idempotent; a boot failure disposes
// everything created so far in reverse order.

import { KwivaError } from "../errors/errors";

import { createResourceStack } from "./resources";

export type AppState =
  | "Defined"
  | "Created"
  | "Booting"
  | "Ready"
  | "Listening"
  | "Closing"
  | "Closed"
  | "Failed";

/** A cleanup callback (sync or async). */
export type LifecycleDisposer = () => void | Promise<void>;

/** One ordered boot phase; it may return a disposer for what it acquired. */
export interface LifecyclePhase {
  readonly name: string;
  run(): void | LifecycleDisposer | Promise<void | LifecycleDisposer>;
}

/** What `close()` resolves with; shutdown never throws to the caller. */
export interface CloseReport {
  readonly state: AppState;
  readonly errors: readonly unknown[];
}

export interface AppLifecycle {
  readonly state: AppState;
  /** Defined → Created. */
  create(): void;
  /** Created → Booting → Ready, or Booting → Failed + disposal. */
  boot(): Promise<void>;
  /** Ready → Listening. */
  listen(): void;
  /** Any state → Closing → Closed; idempotent. */
  close(): Promise<CloseReport>;
  /** Register a disposer (runs in reverse order at close). */
  onDispose(disposer: LifecycleDisposer): void;
}

export interface LifecycleOptions {
  /** Ordered boot phases, run by `boot()`. */
  readonly phases?: readonly LifecyclePhase[];
  /** Cleanup registered up front (disposed last, in reverse). */
  readonly disposers?: readonly LifecycleDisposer[];
}

const TRANSITIONS: Record<AppState, readonly AppState[]> = {
  Defined: ["Created", "Closing"],
  Created: ["Booting", "Closing"],
  Booting: ["Ready", "Failed", "Closing"],
  Ready: ["Listening", "Closing"],
  Listening: ["Closing"],
  Failed: ["Closing", "Closed"],
  Closing: ["Closed"],
  Closed: [],
};

/** Invalid transition or lifecycle misuse. */
export class LifecycleError extends KwivaError {
  readonly from?: AppState;
  readonly to?: AppState;

  constructor(fromOrMessage: AppState | string, to?: AppState) {
    super(
      "INTERNAL",
      typeof fromOrMessage === "string"
        ? fromOrMessage
        : `invalid lifecycle transition: ${fromOrMessage} → ${to ?? "?"}`
    );
    this.name = "LifecycleError";
    if (typeof fromOrMessage !== "string") {
      this.from = fromOrMessage;
      if (to !== undefined) this.to = to;
    }
  }
}

/** Create an app lifecycle in the `Defined` state. */
export function createLifecycle(options: LifecycleOptions = {}): AppLifecycle {
  let state: AppState = "Defined";
  let closePromise: Promise<CloseReport> | undefined;
  const resources = createResourceStack();

  for (const disposer of options.disposers ?? []) {
    resources.acquire(disposer, (entry) => entry());
  }

  const transition = (next: AppState): void => {
    if (!TRANSITIONS[state].includes(next)) {
      throw new LifecycleError(state, next);
    }
    state = next;
  };

  const disposeResources = () => disposeResourcesOf(resources);

  const boot = async (): Promise<void> => {
    transition("Booting");
    try {
      await runPhases(options, resources);
      transition("Ready");
    } catch (error: unknown) {
      transition("Failed");
      const disposalErrors = await disposeResources();
      if (disposalErrors.length > 0) {
        throw new AggregateError(
          [error, ...disposalErrors],
          "boot failed and resource disposal failed"
        );
      }
      throw error;
    }
  };

  const listen = (): void => {
    transition("Listening");
  };

  const close = (): Promise<CloseReport> => {
    if (closePromise !== undefined) return closePromise;
    if (state === "Closed") return Promise.resolve({ state, errors: [] });
    if (state === "Closing") {
      // Re-entrant close from a disposer: this call cannot wait on itself.
      return Promise.resolve({ state: "Closing", errors: [] });
    }
    transition("Closing");
    closePromise = (async (): Promise<CloseReport> => {
      const errors = await disposeResources();
      state = "Closed";
      return { state, errors };
    })();
    return closePromise;
  };

  const onDispose = (disposer: LifecycleDisposer): void => {
    if (state === "Closing" || state === "Closed") {
      throw new LifecycleError(
        `cannot register a disposer after the lifecycle reached ${state}`
      );
    }
    resources.acquire(disposer, (entry) => entry());
  };

  return {
    get state(): AppState {
      return state;
    },
    create: () => transition("Created"),
    boot,
    listen,
    close,
    onDispose,
  };
}

async function disposeResourcesOf(
  resources: ReturnType<typeof createResourceStack>
): Promise<unknown[]> {
  try {
    await resources.disposeAll();
    return [];
  } catch (error: unknown) {
    if (error instanceof AggregateError) return [...error.errors];
    return [error];
  }
}

async function runPhases(
  options: LifecycleOptions,
  resources: ReturnType<typeof createResourceStack>
): Promise<void> {
  for (const phase of options.phases ?? []) {
    const disposer = await phase.run();
    if (typeof disposer === "function") {
      resources.acquire(disposer, (entry) => entry());
    }
  }
}
