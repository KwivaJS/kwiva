// Deferred-event state helper (Laravel `Dispatcher::defer`). Emissions made
// inside a defer block are buffered and run only after the callback succeeds;
// on failure they are discarded. Nested defers restore the outer state.

export interface DeferState<TTask> {
  deferring: boolean;
  deferred: TTask[];
  names: readonly string[] | null;
}

/** Whether an emission should be buffered instead of delivered now. */
export function shouldDefer<TTask>(
  state: DeferState<TTask>,
  name: string
): boolean {
  return (
    state.deferring && (state.names === null || state.names.includes(name))
  );
}

/** Run `callback` while deferring, then flush buffered tasks in order. */
export async function runDeferred<TTask, TResult>(
  state: DeferState<TTask>,
  names: readonly string[] | null,
  callback: () => TResult | Promise<TResult>,
  execute: (task: TTask) => Promise<void>
): Promise<TResult> {
  const previous = {
    deferring: state.deferring,
    deferred: state.deferred,
    names: state.names,
  };
  state.deferring = true;
  state.deferred = [];
  state.names = names;
  try {
    const result = await callback();
    state.deferring = false;
    for (const task of state.deferred) await execute(task);
    return result;
  } finally {
    state.deferring = previous.deferring;
    state.deferred = previous.deferred;
    state.names = previous.names;
  }
}
