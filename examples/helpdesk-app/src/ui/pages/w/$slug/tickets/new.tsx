import { useForm } from "@kwiva/client";
import type { UseFormResult } from "@kwiva/client";
import { definePage } from "@kwiva/ui";
import type { FormEvent } from "react";

import { pageHead } from "../../../../layouts/root";
import { requireWorkspace, workspacePath } from "../../../../lib/workspace";
import type {
  TicketPriority,
  WorkspaceView,
} from "../../../../../app/contracts";

const PRIORITIES: readonly TicketPriority[] = [
  "low",
  "normal",
  "high",
  "urgent",
];

type NewTicketProps = {
  workspace: WorkspaceView;
  requesterId: string;
};

type TicketDraft = {
  subject: string;
  body: string;
  priority: TicketPriority;
  tags: string;
};

function TicketDraftFields({ form }: { form: UseFormResult<TicketDraft> }) {
  return (
    <>
      <label>
        Subject
        <input
          name="subject"
          value={form.data.subject}
          onChange={(event) => form.setData("subject", event.target.value)}
          required
        />
      </label>
      <label>
        Description
        <textarea
          name="body"
          value={form.data.body}
          onChange={(event) => form.setData("body", event.target.value)}
          required
        />
      </label>
      <label>
        Priority
        <select
          name="priority"
          value={form.data.priority}
          onChange={(event) =>
            form.setData("priority", event.target.value as TicketPriority)
          }
        >
          {PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {priority}
            </option>
          ))}
        </select>
      </label>
      <label>
        Tags (comma separated)
        <input
          name="tags"
          value={form.data.tags}
          onChange={(event) => form.setData("tags", event.target.value)}
        />
      </label>
    </>
  );
}

function CreateTicketForm({
  slug,
  workspaceId,
  requesterId,
}: {
  slug: string;
  workspaceId: string;
  requesterId: string;
}) {
  const form = useForm<TicketDraft>(
    { subject: "", body: "", priority: "normal", tags: "" },
    {
      transform: (data) => ({
        workspaceId,
        requesterId,
        subject: data.subject.trim(),
        body: data.body.trim(),
        priority: data.priority,
        tags: data.tags
          .split(",")
          .map((tag) => tag.trim())
          .filter((tag) => tag !== ""),
      }),
    }
  );
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const result = await form.post("DeskTicketController.addTickets", {
      params: { slug },
    });
    if (result === undefined) return;
    const id = (result as { id?: unknown }).id;
    window.location.assign(
      typeof id === "string" ? `/w/${slug}/tickets/${id}` : `/w/${slug}/tickets`
    );
  };
  const message = form.errors.subject?.[0] ?? form.errors.body?.[0] ?? "";
  return (
    <form className="ticket-form" onSubmit={submit}>
      <TicketDraftFields form={form} />
      <button type="submit" disabled={form.processing}>
        {form.processing ? "Creating…" : "Create ticket"}
      </button>
      <p className="ticket-form__error" role="alert">
        {message}
      </p>
    </form>
  );
}

// NewTicketPage — `/w/:slug/tickets/new` (static segment outranks `:id`).
export const NewTicketPage = definePage<NewTicketProps>({
  head: ({ workspace }) =>
    pageHead({
      title: `New ticket — ${workspace.name}`,
      path: workspacePath(workspace.slug, "tickets/new"),
      robots: "noindex",
    }),
  load: async (ctx) => {
    const { workspace, userId } = await requireWorkspace(ctx);
    return { workspace, requesterId: userId };
  },
  render: ({ workspace, requesterId }) => (
    <section className="ticket-new">
      <h2>New ticket in {workspace.name}</h2>
      <CreateTicketForm
        slug={workspace.slug}
        workspaceId={workspace.id}
        requesterId={requesterId}
      />
    </section>
  ),
});
