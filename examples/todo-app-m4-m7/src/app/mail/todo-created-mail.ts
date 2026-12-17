import {
  defineMail,
  mailButton,
  mailPanel,
  mailTable,
  renderMarkdown,
  renderString,
} from "@kwivajs/mail";

// Data is a type alias so it satisfies `Record<string, unknown>`.
export type TodoCreatedNotice = {
  id: string;
  title: string;
  ownerEmail: string;
  url: string;
};

/** Plain-text alternative (`{{ key }}` placeholders via `renderString`). */
export const TODO_CREATED_TEXT =
  "A new todo was created.\n\nid: {{ id }}\ntitle: {{ title }}\nowner: {{ ownerEmail }}\n";

/**
 * Markdown source for the HTML alternative. Both the markdown and text
 * templates use `{{ key }}` placeholders; `renderMarkdown` interpolates then
 * compiles to HTML (`mailPanel`/`mailTable`/`mailButton` supply email-safe
 * markup).
 */
export const TODO_CREATED_MARKDOWN = [
  "## New todo created",
  "",
  // `mailPanel` content is raw email-safe HTML (marked does not parse inline
  // markdown inside an HTML block), so emphasis is written as markup here.
  mailPanel("<strong>{{ title }}</strong> — added by {{ ownerEmail }}", {
    raw: true,
  }),
  "",
  mailTable(
    ["Field", "Value"],
    [
      ["ID", "{{ id }}"],
      ["Title", "{{ title }}"],
      ["Owner", "{{ ownerEmail }}"],
    ]
  ),
  "",
  mailButton({ text: "Open todo", url: "/todos/{{ id }}" }),
].join("\n");

// TodoCreatedMail — a markdown mailable: `render` is the text alternative,
// `markdown` compiles to the HTML alternative. Dispatch is
// `TodoCreatedMail.to(recipient).send(data)`; the transport is process-wide
// (`setTransport` — the memory transport in tests).
export const TodoCreatedMail = defineMail<string, TodoCreatedNotice>({
  to: (recipient) => recipient,
  from: { address: "todos@example.com", name: "Kwiva Todos" },
  subject: (data) => `New todo: ${data.title}`,
  render: (data) => renderString(TODO_CREATED_TEXT, data),
  markdown: TODO_CREATED_MARKDOWN,
});

/** Convenience: render the mail's HTML alternative for one payload. */
export function todoCreatedHtml(data: TodoCreatedNotice): string {
  return renderMarkdown(TODO_CREATED_MARKDOWN, data);
}
