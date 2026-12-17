// In-memory pg-boss double used by this package's tests.
//
// Not exported from the package barrel: it exists so the adapter tests can
// exercise routing, leases, retries and error paths without a live database.
// It models the slice of pg-boss the engine uses (see `PgBossLike`).

import type { PgBossLike } from "./engine";
import type { JobInsertLike, ListedJob } from "./envelope";
import type { DatabaseLike } from "./sql";

export interface StoredJob {
  queue: string;
  data: object;
  state: string;
  startAfter: Date;
}

/** Which pg-boss call an injected failure belongs to. */
export type FakeBossOp =
  | "start"
  | "insert"
  | "fetch"
  | "complete"
  | "fail"
  | "deleteJob"
  | "touch"
  | "update"
  | "retry"
  | "findJobs"
  | "deleteAllJobs"
  | "health"
  | "executeSql";

export class FakeBoss implements PgBossLike {
  readonly queues: string[] = [];
  readonly inserted: Array<{
    queue: string;
    jobs: ReadonlyArray<JobInsertLike>;
  }> = [];
  readonly stored = new Map<string, StoredJob>();
  readonly completed: string[] = [];
  readonly failed: Array<{ id: string; data: unknown }> = [];
  readonly touched: string[] = [];
  readonly retried: string[] = [];
  readonly fetchCalls: Array<{
    queue: string;
    options?: { batchSize?: number; lockMs?: number };
  }> = [];
  readonly errors = new Map<FakeBossOp, Error>();
  db: DatabaseLike | undefined;
  started = false;
  stopped = false;
  healthValue: boolean | undefined = true;
  private sequence = 0;

  /** Throw the injected error for `op`, when one is configured. */
  async gate(op: FakeBossOp): Promise<void> {
    const error = this.errors.get(op);
    if (error !== undefined) throw error;
  }

  async start(): Promise<unknown> {
    await this.gate("start");
    this.started = true;
    return this;
  }
  async stop(): Promise<void> {
    this.stopped = true;
  }
  async createQueue(name: string): Promise<void> {
    this.queues.push(name);
  }
  async insert(
    name: string,
    jobs: ReadonlyArray<JobInsertLike>
  ): Promise<string[] | null> {
    await this.gate("insert");
    this.inserted.push({ queue: name, jobs });
    const ids: string[] = [];
    for (const job of jobs) {
      const id = job.id ?? `boss-${(this.sequence += 1)}`;
      this.stored.set(id, {
        queue: name,
        data: job.data ?? {},
        state: "created",
        startAfter: job.startAfter ?? new Date(0),
      });
      ids.push(id);
    }
    return ids;
  }
  async fetch(
    name: string,
    options?: { batchSize?: number; lockMs?: number }
  ): Promise<Array<{ id: string; data: unknown }>> {
    await this.gate("fetch");
    this.fetchCalls.push({ queue: name, options });
    const out: Array<{ id: string; data: unknown }> = [];
    for (const [id, entry] of this.stored) {
      if (out.length >= (options?.batchSize ?? 50)) break;
      if (entry.queue !== name || entry.state !== "created") continue;
      entry.state = "active";
      out.push({ id, data: entry.data });
    }
    return out;
  }
  async complete(_name: string, id: string): Promise<unknown> {
    await this.gate("complete");
    this.completed.push(id);
    this.stored.delete(id);
    return {};
  }
  async fail(_name: string, id: string, data?: unknown): Promise<unknown> {
    await this.gate("fail");
    this.failed.push({ id, data });
    const entry = this.stored.get(id);
    if (entry !== undefined) entry.state = "failed";
    return {};
  }
  async deleteJob(_name: string, id: string): Promise<unknown> {
    await this.gate("deleteJob");
    this.stored.delete(id);
    return {};
  }
  async touch(_name: string, id: string): Promise<{ affected?: number }> {
    await this.gate("touch");
    this.touched.push(id);
    return { affected: this.stored.has(id) ? 1 : 0 };
  }
  async update(
    _name: string,
    data: object | null,
    options?: { id?: string; startAfter?: Date; priority?: number }
  ): Promise<unknown> {
    await this.gate("update");
    const entry = this.stored.get(options?.id ?? "");
    if (entry !== undefined) {
      entry.data = data ?? {};
      entry.startAfter = options?.startAfter ?? entry.startAfter;
    }
    return {};
  }
  async retry(_name: string, id: string): Promise<unknown> {
    await this.gate("retry");
    this.retried.push(id);
    const entry = this.stored.get(id);
    if (entry !== undefined) entry.state = "created";
    return {};
  }
  async findJobs(
    name: string,
    options?: { id?: string; key?: string; queued?: boolean; limit?: number }
  ): Promise<ListedJob[]> {
    await this.gate("findJobs");
    const out: ListedJob[] = [];
    for (const [id, entry] of this.stored) {
      if (out.length >= (options?.limit ?? 100)) break;
      if (entry.queue !== name) continue;
      if (options?.id !== undefined && options.id !== id) continue;
      if (options?.queued === true && entry.state !== "created") continue;
      if (
        options?.key !== undefined &&
        (entry.data as { uniqueKey?: string }).uniqueKey !== options.key
      ) {
        continue;
      }
      out.push({
        id,
        data: entry.data,
        state: entry.state,
        startAfter: entry.startAfter,
      });
    }
    return out;
  }
  async deleteAllJobs(name?: string): Promise<number | null> {
    await this.gate("deleteAllJobs");
    for (const [id, entry] of [...this.stored]) {
      if (name === undefined || entry.queue === name) this.stored.delete(id);
    }
    return 0;
  }
  getDb(): DatabaseLike {
    if (this.db === undefined) throw new Error("fake boss has no database");
    return this.db;
  }
  async health(): Promise<boolean> {
    await this.gate("health");
    return this.healthValue === true;
  }
}
