import { defineMail } from "@kwiva/mail";

export type TodoNotice = {
  id: string;
  title: string;
};

export const TodoMail = defineMail<string, TodoNotice>({
  to: (recipient) => recipient,
  subject: (data) => `Todo created: ${data.title}`,
  render: (data) =>
    `A new todo was created.\n\nid: ${data.id}\ntitle: ${data.title}\n`,
});
