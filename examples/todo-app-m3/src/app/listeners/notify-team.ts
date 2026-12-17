import { defineListener } from "@kwivajs/events";

import { NOTIFY_TO } from "../controllers/todo";
import { TodoCreatedEvent } from "../events/todo-created";
import { TodoMail } from "../mail/todo-mail";

/** Notify the team inbox on every created todo (auto-subscribed). */
export const NotifyTeamListener = defineListener({
  on: TodoCreatedEvent,
  handle: async (event) => {
    await TodoMail.send(NOTIFY_TO, event);
    console.log("Mail sent");
  },
});
