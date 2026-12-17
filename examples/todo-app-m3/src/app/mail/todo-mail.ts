import { Attachment, defineMail } from "@kwivajs/mail";

export type TodoNotice = {
  id: string;
  title: string;
};

export const TodoMail = defineMail<string, TodoNotice>({
  to: (recipient) => recipient,
  from: { address: "todos@example.com", name: "Kwiva Todos" },
  subject: (data) => `Todo created: ${data.title}`,
  render: (data) =>
    `A new todo was created.\n\nid: ${data.id}\ntitle: ${data.title}\n`,
  attachments: (data) => [
    Attachment.fromData(`Todo: ${data.title}`, "todo.txt", "text/plain"),
  ],
});
