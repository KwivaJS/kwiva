// AsyncQueue — unbounded multi-producer inbox for one WS connection.
//
// Two consumption styles: `take()` (single pending value, used by the
// generator driver to feed client → server messages into `yield`
// expressions) and the async iterator (used by channel subscriptions).

export class AsyncQueue<T = unknown> {
  private items: T[] = [];
  private waiters: ((v: IteratorResult<T>) => void)[] = [];
  private closed = false;

  push(v: T): void {
    if (this.closed) return;
    if (this.waiters.length > 0) {
      const w = this.waiters.shift();
      w?.({ value: v, done: false });
    } else {
      this.items.push(v);
    }
  }

  /** Resolve with the next value (undefined once closed and drained). */
  take(): Promise<T | undefined> {
    if (this.items.length > 0) return Promise.resolve(this.items.shift());
    if (this.closed) return Promise.resolve(undefined);
    return new Promise<T | undefined>((res) => {
      this.waiters.push((r) => {
        res(r.done === true ? undefined : r.value);
      });
    });
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<T> {
    while (true) {
      if (this.items.length > 0) {
        const v = this.items.shift();
        if (v !== undefined) yield v;
        continue;
      }
      if (this.closed) break;
      const next = await new Promise<IteratorResult<T>>((res) =>
        this.waiters.push(res)
      );
      if (next.done) break;
      yield next.value;
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    while (this.waiters.length > 0) {
      const w = this.waiters.shift();
      w?.({ value: undefined as T, done: true });
    }
  }
}
