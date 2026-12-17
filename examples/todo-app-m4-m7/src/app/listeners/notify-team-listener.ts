import { createLogger } from "@kwivajs/core";
import { defineListener } from "@kwivajs/events";

import { TodoCreatedEvent } from "../events/todo-created";
import { TodoCreatedMail } from "../mail/todo-created-mail";

const logger = createLogger({ level: "error" }).child({
  scope: "notify-team-listener",
});

/** The team inbox notified on every created todo. */
export const NOTIFY_TEAM = "team@example.com";

// NotifyTeamListener — declares itself a consumer of TodoCreatedEvent and
// auto-subscribes on import (Laravel listener discovery). `shouldHandle` gates
// delivery (no mail when the payload opts out); `failed` observes handle
// failures (which still surface from `emit`); `queue` records the deferred
// delivery metadata the dispatcher will honor.
export const NotifyTeamListener = defineListener({
  on: TodoCreatedEvent,
  shouldHandle: (event) => event.notify !== false,
  queue: { tries: 3, backoff: "exponential", delayMs: 0 },
  handle: async (event) => {
    await TodoCreatedMail.send(NOTIFY_TEAM, {
      id: event.id,
      title: event.title,
      ownerEmail: event.ownerEmail,
      url: `http://localhost:3000/todos/${event.id}`,
    });
  },
  failed: (event, error) => {
    logger.error("todo notification failed", {
      id: event.id,
      error: error instanceof Error ? error.message : String(error),
    });
  },
});
