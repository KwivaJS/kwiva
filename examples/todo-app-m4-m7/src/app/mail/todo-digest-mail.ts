import { defineMail, renderString } from "@kwivajs/mail";

export type TodoDigestNotice = {
  email: string;
  total: number;
  open: number;
  done: number;
};

export const TODO_DIGEST_TEXT =
  "Todo digest for {{ email }}\n\nTotal: {{ total }}\nOpen: {{ open }}\nDone: {{ done }}\n";

// TodoDigestMail — sent by the scheduled `SendTodoDigestJob`; plain text is
// enough here (no markdown alternative).
export const TodoDigestMail = defineMail<string, TodoDigestNotice>({
  to: (recipient) => recipient,
  from: { address: "digest@example.com", name: "Kwiva Todos" },
  subject: (data) => `Todo digest (${String(data.open)} open)`,
  render: (data) => renderString(TODO_DIGEST_TEXT, data),
});
