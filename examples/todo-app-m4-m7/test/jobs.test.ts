// M6 regressions: dispatch fidelity (fake queue), input validation,
// dispatchSync side effects, the overlap guard, scheduled-task determinism,
// and a task that really prunes rows.

import { afterEach, describe, expect, test } from "bun:test";

import { createLogger } from "@kwivajs/core";
import {
  clearOverlapLocks,
  dispatch,
  dispatchSync,
  fakeQueue,
  JobReleaseError,
  runTask,
  startScheduler,
} from "@kwivajs/jobs";

import { PruneDoneTodosTask } from "../src/app/tasks/prune-done-todos-task";
import { TodoDigestTask } from "../src/app/tasks/todo-digest-task";
import { SendTodoNoticeJob } from "../src/app/jobs/send-todo-notice-job";
import type { SendTodoNoticeInput } from "../src/app/jobs/send-todo-notice-job";
import { authed, boot, bootWithUser, teardown } from "./harness";

const json = (body: unknown, init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { "content-type": "application/json", ...init.headers },
  body: JSON.stringify(body),
});

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

afterEach(async () => {
  clearOverlapLocks();
  await teardown();
});

describe("jobs", () => {
  test("creating a todo dispatches the notice job (fake queue)", async () => {
    const { booted, session } = await bootWithUser();
    const queue = fakeQueue();
    try {
      const res = await booted.server.handle(
        new Request(
          "http://localhost/todos",
          authed(json({ title: "Queued" }, { method: "POST" }), session)
        )
      );
      expect(res.status).toBe(201);
      const created = (await res.json()) as { id: string };

      queue.assertDispatched(
        SendTodoNoticeJob,
        (input) =>
          (input as SendTodoNoticeInput).todoId === created.id &&
          (input as SendTodoNoticeInput).ownerEmail === session.user.email
      );
      // Exactly one job: creating a todo dispatches the notice and nothing else.
      queue.assertDispatchedCount(1);
    } finally {
      queue.restore();
    }
  });

  test("dispatch validates job input", async () => {
    await boot();
    await expect(
      dispatch(SendTodoNoticeJob, {
        todoId: "",
        title: "T",
        ownerEmail: "not-an-email",
      })
    ).rejects.toThrow(/validation/i);
  });

  test("dispatchSync runs the handler and sends the mail", async () => {
    const { transport } = await boot();
    const result = await dispatchSync(SendTodoNoticeJob, {
      todoId: "todo-1",
      title: "Sync",
      ownerEmail: "owner@example.com",
    });
    expect(result).toBeUndefined();
    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]?.to).toEqual(["owner@example.com"]);
    expect(transport.sent[0]?.subject).toBe("Todo digest (1 open)");
    expect(transport.sent[0]?.body).toContain("Total: 1");
  });

  test("withoutOverlap rejects a concurrent run for the same key", async () => {
    const middleware = SendTodoNoticeJob.middleware[0];
    expect(middleware).toBeDefined();
    const ctx = {
      id: "job-1",
      queue: "mail",
      attempt: 1,
      input: {
        todoId: "key-1",
        title: "T",
        ownerEmail: "owner@example.com",
      } satisfies SendTodoNoticeInput,
      logger: createLogger({ level: "error" }),
      signal: new AbortController().signal,
    };

    let released = false;
    const first = middleware?.(ctx, async () => {
      await sleep(30);
      released = true;
      return "first";
    });
    await expect(middleware?.(ctx, async () => "second")).rejects.toThrow(
      JobReleaseError
    );
    expect(await first).toBe("first");
    expect(released).toBe(true);

    // The lock is released after the run, so the next attempt goes through.
    expect(await middleware?.(ctx, async () => "third")).toBe("third");
  });

  test("the scheduler ticks deterministically and honors cron", async () => {
    const queue = fakeQueue();
    const scheduler = startScheduler({
      tasks: [TodoDigestTask, PruneDoneTodosTask],
      tickMs: 10_000_000,
    });
    try {
      const midnight = await scheduler.tick(new Date("2026-01-01T00:00:00Z"));
      expect(midnight.dispatched).toEqual([TodoDigestTask]);
      expect(midnight.skipped).toContain(PruneDoneTodosTask);

      const minuteLater = await scheduler.tick(
        new Date("2026-01-01T00:01:00Z")
      );
      expect(minuteLater.dispatched).toEqual([TodoDigestTask]);

      const threeAm = await scheduler.tick(new Date("2026-01-01T03:00:00Z"));
      expect(threeAm.dispatched).toEqual([TodoDigestTask, PruneDoneTodosTask]);

      queue.assertDispatchedCount(4);
    } finally {
      scheduler.stop();
      queue.restore();
    }
  });

  test("PruneDoneTodosTask deletes only completed todos", async () => {
    const { booted, session } = await bootWithUser();

    const makeTodo = async (title: string): Promise<string> => {
      const res = await booted.server.handle(
        new Request(
          "http://localhost/todos",
          authed(json({ title }, { method: "POST" }), session)
        )
      );
      return ((await res.json()) as { id: string }).id;
    };
    const open = await makeTodo("Keep me");
    const done = await makeTodo("Delete me");
    await booted.server
      .handle(
        new Request(
          `http://localhost/todos/${done}`,
          authed(json({ done: true }, { method: "PATCH" }), session)
        )
      )
      .then((res) => res.arrayBuffer());

    const pruned = await runTask(PruneDoneTodosTask, {
      now: new Date("2026-01-01T03:00:00Z"),
    });
    expect(pruned).toBe(1);

    const listRes = await booted.server.handle(
      new Request("http://localhost/todos", authed({}, session))
    );
    const remaining = (await listRes.json()) as Array<{ id: string }>;
    expect(remaining.map((row) => row.id)).toEqual([open]);
  });
});
