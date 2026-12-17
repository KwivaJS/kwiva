// M7 regressions: domain events fan out to mail (listener) and WebSocket
// (broadcast bridge), the notify opt-out gates delivery, and the digest
// mailable reports live counts.

import { afterEach, describe, expect, test } from "bun:test";

import { subscribe } from "@kwivajs/http";
import { dispatchSync } from "@kwivajs/jobs";

import { TodoCompletedEvent } from "../src/app/events/todo-completed";
import { TodoCreatedEvent } from "../src/app/events/todo-created";
import { SendTodoDigestJob } from "../src/app/jobs/send-todo-digest-job";
import {
  NOTIFY_TEAM,
  NotifyTeamListener,
} from "../src/app/listeners/notify-team-listener";
import { authed, boot, bootWithUser, teardown } from "./harness";

const json = (body: unknown, init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { "content-type": "application/json", ...init.headers },
  body: JSON.stringify(body),
});

afterEach(async () => {
  await teardown();
});

describe("events, listeners, and mail", () => {
  test("creating a todo mails the team and broadcasts on the owner channel", async () => {
    const { booted, transport, session } = await bootWithUser();
    const messages: unknown[] = [];
    const off = subscribe(`todos.${session.user.id}`, (message) => {
      messages.push(message);
    });
    try {
      const res = await booted.server.handle(
        new Request(
          "http://localhost/todos",
          authed(json({ title: "Ship it" }, { method: "POST" }), session)
        )
      );
      expect(res.status).toBe(201);
      const todo = (await res.json()) as { id: string; title: string };

      // Mail: the listener rendered the markdown alternative.
      expect(transport.sent).toHaveLength(1);
      const mail = transport.sent[0];
      expect(mail?.to).toEqual([NOTIFY_TEAM]);
      expect(mail?.subject).toBe("New todo: Ship it");
      expect(mail?.from).toBe("Kwiva Todos <todos@example.com>");
      expect(mail?.body).toContain("title: Ship it");
      expect(mail?.html).toContain("New todo created");
      expect(mail?.html).toContain("<strong>Ship it</strong>");
      expect(mail?.html).toContain(`/todos/${todo.id}`);

      // WebSocket: the declared broadcast config narrowed the payload.
      expect(messages).toEqual([
        { event: "todo.created", data: { id: todo.id, title: "Ship it" } },
      ]);

      // `queue` metadata is recorded on the listener for the M6 dispatcher.
      expect(NotifyTeamListener.queue).toEqual({
        tries: 3,
        backoff: "exponential",
        delayMs: 0,
      });
    } finally {
      off();
    }
  });

  test("the notify opt-out suppresses mail for a payload", async () => {
    const { transport } = await boot();
    await TodoCreatedEvent.emit({
      id: "todo-silent",
      title: "Silent",
      ownerId: "user-1",
      ownerEmail: "owner@example.com",
      notify: false,
    });
    expect(transport.sent).toHaveLength(0);
  });

  test("completing a todo emits once and broadcasts the full payload", async () => {
    const { booted, transport, session } = await bootWithUser();
    const created = await booted.server.handle(
      new Request(
        "http://localhost/todos",
        authed(json({ title: "Finish" }, { method: "POST" }), session)
      )
    );
    const todo = (await created.json()) as { id: string };
    transport.clear();

    const messages: unknown[] = [];
    const events: Array<{ id: string }> = [];
    const offMessages = subscribe(`todos.${session.user.id}`, (message) => {
      messages.push(message);
    });
    const offEvent = TodoCompletedEvent.on("test", (event) => {
      events.push(event);
    });
    try {
      const patch = await booted.server.handle(
        new Request(
          `http://localhost/todos/${todo.id}`,
          authed(json({ done: true }, { method: "PATCH" }), session)
        )
      );
      expect(patch.status).toBe(200);

      expect(events.map((event) => event.id)).toEqual([todo.id]);
      expect(messages).toEqual([
        {
          event: "todo.completed",
          data: {
            id: todo.id,
            title: "Finish",
            ownerId: session.user.id,
          },
        },
      ]);
      // No completion listener mails anyone.
      expect(transport.sent).toHaveLength(0);

      // Idempotent transition: patching `done: true` again does not re-emit.
      await booted.server.handle(
        new Request(
          `http://localhost/todos/${todo.id}`,
          authed(json({ done: true }, { method: "PATCH" }), session)
        )
      );
      expect(events).toHaveLength(1);
      expect(messages).toHaveLength(1);
    } finally {
      offMessages();
      offEvent();
    }
  });

  test("the digest job counts the board and mails it", async () => {
    const { booted, transport, session } = await bootWithUser();
    const create = async (title: string): Promise<string> => {
      const res = await booted.server.handle(
        new Request(
          "http://localhost/todos",
          authed(json({ title }, { method: "POST" }), session)
        )
      );
      return ((await res.json()) as { id: string }).id;
    };
    await create("First");
    const second = await create("Second");
    await booted.server.handle(
      new Request(
        `http://localhost/todos/${second}`,
        authed(json({ done: true }, { method: "PATCH" }), session)
      )
    );
    transport.clear();

    const result = await dispatchSync(SendTodoDigestJob, {
      email: "digest@example.com",
    });
    expect(result).toEqual({ total: 2, open: 1, done: 1 });
    expect(transport.sent[0]?.to).toEqual(["digest@example.com"]);
    expect(transport.sent[0]?.subject).toBe("Todo digest (1 open)");
    expect(transport.sent[0]?.body).toContain("Total: 2");
    expect(transport.sent[0]?.body).toContain("Open: 1");
    expect(transport.sent[0]?.body).toContain("Done: 1");
  });
});
