import { createLogger } from "@kwivajs/core";
import { v } from "@kwivajs/http";
import { defineJob, withoutOverlap } from "@kwivajs/jobs";

import { TodoDigestMail } from "../mail/todo-digest-mail";

const logger = createLogger({ level: "error" }).child({
  scope: "send-todo-notice-job",
});

export type SendTodoNoticeInput = {
  todoId: string;
  title: string;
  ownerEmail: string;
};

// SendTodoNoticeJob — a retrying job on the `mail` queue. Input is validated
// on dispatch AND before every attempt; `withoutOverlap` keys on the todo id
// so a burst of dispatches for one todo never delivers twice concurrently.
export const SendTodoNoticeJob = defineJob<SendTodoNoticeInput>({
  input: v.object({
    todoId: v.pipe(v.string(), v.minLength(1)),
    title: v.pipe(v.string(), v.minLength(1)),
    ownerEmail: v.pipe(v.string(), v.email()),
  }),
  queue: "mail",
  tries: 3,
  backoff: "exponential",
  backoffMs: 50,
  maxBackoffMs: 500,
  jitter: true,
  middleware: [
    withoutOverlap((ctx) => String((ctx.input as SendTodoNoticeInput).todoId)),
  ],
  onSuccess: (ctx) => {
    logger.info("todo notice delivered", { todoId: ctx.input.todoId });
  },
  onFailure: (ctx) => {
    logger.error("todo notice failed", { todoId: ctx.input.todoId });
  },
  handler: async (input) => {
    await TodoDigestMail.send(input.ownerEmail, {
      email: input.ownerEmail,
      total: 1,
      open: 1,
      done: 0,
    });
  },
});
