import { useForm, useUpload } from "@kwiva/client";
import { definePage, Link, notFound } from "@kwiva/ui";
import type { FormEvent } from "react";

import { pageHead } from "../../../../layouts/root";
import { requireWorkspace, workspacePath } from "../../../../lib/workspace";
import type {
  AttachmentView,
  CommentView,
  TicketStatus,
  TicketView,
  WorkspaceView,
} from "../../../../../app/contracts";

const STATUSES: readonly TicketStatus[] = [
  "open",
  "pending",
  "resolved",
  "closed",
];

type TicketDetailProps = {
  workspace: WorkspaceView;
  ticket: TicketView;
  comments: CommentView[];
  attachments: AttachmentView[];
};

function StatusForm({ id, status }: { id: string; status: TicketStatus }) {
  const form = useForm({ status });
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    await form.patch("DeskTicketController.addStatus", { params: { id } });
    window.location.reload();
  };
  return (
    <form className="ticket-status" onSubmit={submit}>
      <label>
        Status
        <select
          name="status"
          value={form.data.status}
          onChange={(event) =>
            form.setData("status", event.target.value as TicketStatus)
          }
        >
          {STATUSES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={form.processing}>
        Update
      </button>
    </form>
  );
}

function CommentForm({
  ticketId,
  userId,
}: {
  ticketId: string;
  userId: string;
}) {
  const form = useForm(
    { body: "" },
    { transform: (data) => ({ userId, body: data.body.trim() }) }
  );
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const result = await form.post("DeskCommentController.addComments", {
      params: { id: ticketId },
    });
    if (result !== undefined) window.location.reload();
  };
  return (
    <form className="comment-form" onSubmit={submit}>
      <label>
        Reply
        <textarea
          name="body"
          value={form.data.body}
          onChange={(event) => form.setData("body", event.target.value)}
          required
        />
      </label>
      <button type="submit" disabled={form.processing}>
        Add comment
      </button>
    </form>
  );
}

function AttachmentForm({
  ticketId,
  workspaceId,
}: {
  ticketId: string;
  workspaceId: string;
}) {
  const upload = useUpload("DeskAttachmentController.addAttachments");
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("file");
    if (!(input instanceof HTMLInputElement) || input.files === null) return;
    const file = input.files[0];
    if (file === undefined) return;
    await upload.mutateAsync({ file, fields: { ticketId, workspaceId } });
    window.location.reload();
  };
  return (
    <form className="attachment-form" onSubmit={submit}>
      <label>
        Attach a file
        <input name="file" type="file" required />
      </label>
      <button type="submit" disabled={upload.isPending}>
        Upload
      </button>
    </form>
  );
}

// TicketDetailPage — `/w/:slug/tickets/:id`. Missing or cross-workspace
// tickets 404 instead of leaking their existence.
export const TicketDetailPage = definePage<TicketDetailProps>({
  head: ({ workspace, ticket }) =>
    pageHead({
      title: ticket.subject,
      path: workspacePath(workspace.slug, `tickets/${ticket.id}`),
      description: ticket.body.slice(0, 160),
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "Ticket",
        name: ticket.subject,
        dateCreated: ticket.createdAt,
      },
    }),
  load: async (ctx) => {
    const { ticketService, attachment, workspace } =
      await requireWorkspace(ctx);
    const id = ctx.params.id;
    if (id === undefined) notFound();
    const ticket = await ticketService.byId(id);
    if (ticket === null || ticket.workspaceId !== workspace.id) notFound();
    const [comments, attachments] = await Promise.all([
      ticketService.comments(ticket.id),
      attachment.list(ticket.id),
    ]);
    return { workspace, ticket, comments, attachments };
  },
  render: ({ workspace, ticket, comments, attachments }) => (
    <section className="ticket-detail">
      <h2>{ticket.subject}</h2>
      <p className="ticket-detail__meta">
        {ticket.status} · {ticket.priority} · requester {ticket.requesterId} ·
        assignee {ticket.assigneeId ?? "unassigned"}
      </p>
      <p>
        <Link to={`/w/${workspace.slug}/tickets`}>Back to tickets</Link>
      </p>
      <StatusForm id={ticket.id} status={ticket.status} />
      <div className="ticket-detail__body">{ticket.body}</div>
      <h3>Comments</h3>
      <ul className="comment-list">
        {comments.map((comment) => (
          <li key={comment.id}>
            <strong>{comment.userId}</strong> {comment.body}
          </li>
        ))}
      </ul>
      <CommentForm ticketId={ticket.id} userId={ticket.requesterId} />
      <h3>Attachments</h3>
      <ul className="attachment-list">
        {attachments.map((file) => (
          <li key={file.id}>
            {file.key} ({file.mime}, {file.size} bytes)
          </li>
        ))}
      </ul>
      <AttachmentForm ticketId={ticket.id} workspaceId={workspace.id} />
    </section>
  ),
});
