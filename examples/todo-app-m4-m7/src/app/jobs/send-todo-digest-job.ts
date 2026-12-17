import { v } from "@kwivajs/http";
import { defineJob } from "@kwivajs/jobs";

import { TodoDigestMail } from "../mail/todo-digest-mail";
import { Todo } from "../models/todo";

export type SendTodoDigestInput = { email: string };

// SendTodoDigestJob — counts the todo board and mails a digest. Dispatched by
// the scheduled `TodoDigestTask` (tasks enqueue work; workers run it).
export const SendTodoDigestJob = defineJob<SendTodoDigestInput>({
  input: v.object({ email: v.pipe(v.string(), v.email()) }),
  queue: "mail",
  tries: 2,
  handler: async (input) => {
    const total = await Todo.count();
    const open = await Todo.open().count();
    const done = await Todo.done().count();
    await TodoDigestMail.send(input.email, {
      email: input.email,
      total,
      open,
      done,
    });
    return { total, open, done };
  },
});
