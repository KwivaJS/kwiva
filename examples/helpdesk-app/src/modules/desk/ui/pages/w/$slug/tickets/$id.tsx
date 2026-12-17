import { callRoute, invalidate, useForm } from "@kwivajs/client";
import { definePage, Link, notFound } from "@kwivajs/ui";
import {
  ArrowLeft,
  CalendarDays,
  Hash,
  Paperclip,
  Send,
  Upload,
  UserCheck,
  UserRound,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import type {
  AttachmentView,
  CommentView,
  TicketStatus,
  TicketView,
  WorkspaceView,
} from "#/app/contracts";
import { PageHeader } from "#/ui/components/page-header";
import { PriorityBadge } from "#/ui/components/priority-badge";
import { StatusBadge } from "#/ui/components/status-badge";
import {
  Avatar,
  AvatarFallback,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Separator,
  Textarea,
} from "#/ui/components/ui";
import {
  formatBytes,
  formatDateTime,
  initials,
  shortId,
} from "#/ui/lib/format";
import { pageHead } from "#/ui/lib/head";
import { requireWorkspace, workspacePath } from "#/ui/lib/workspace";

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

function StatusForm({
  id,
  slug,
  status,
}: {
  id: string;
  slug: string;
  status: TicketStatus;
}) {
  const form = useForm({ status });
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const result = await form.post("desk.DeskTicketController.addStatus", {
      params: { id },
      query: { workspace: slug },
    });
    if (result !== undefined) window.location.reload();
  };
  return (
    <form className="grid gap-3" onSubmit={submit}>
      <div className="grid gap-2">
        <Label htmlFor="ticket-status">Status</Label>
        <Select
          id="ticket-status"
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
        </Select>
      </div>
      <Button type="submit" size="sm" disabled={form.processing}>
        {form.processing ? "Updating…" : "Update status"}
      </Button>
      <p className="text-xs text-destructive" role="alert">
        {form.errors.status?.[0] ?? ""}
      </p>
    </form>
  );
}

function CommentForm({ ticketId, slug }: { ticketId: string; slug: string }) {
  const form = useForm(
    { body: "" },
    { transform: (data) => ({ body: data.body.trim() }) }
  );
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const result = await form.post("desk.DeskCommentController.addComments", {
      params: { id: ticketId },
      query: { workspace: slug },
    });
    if (result !== undefined) {
      form.reset();
      window.location.reload();
    }
  };
  return (
    <form className="grid gap-3" onSubmit={submit}>
      <Label htmlFor="comment-body">Reply</Label>
      <Textarea
        id="comment-body"
        name="body"
        placeholder="Write a reply to the requester…"
        value={form.data.body}
        onChange={(event) => form.setData("body", event.target.value)}
        required
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-destructive" role="alert">
          {form.errors.body?.[0] ?? ""}
        </p>
        <Button type="submit" size="sm" disabled={form.processing}>
          <Send />
          {form.processing ? "Sending…" : "Add comment"}
        </Button>
      </div>
    </form>
  );
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return btoa(binary);
}

function AttachmentForm({
  ticketId,
  slug,
}: {
  ticketId: string;
  slug: string;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("file");
    if (!(input instanceof HTMLInputElement) || input.files === null) return;
    const file = input.files[0];
    if (file === undefined) return;
    setPending(true);
    setError("");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await callRoute("desk.DeskAttachmentController.addAttachments", {
        params: { id: ticketId },
        query: { workspace: slug },
        body: {
          name: file.name,
          mime: file.type || "application/octet-stream",
          data: toBase64(bytes),
        },
      });
      await invalidate("DeskAttachmentController");
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPending(false);
    }
  };
  return (
    <form className="grid gap-3" onSubmit={submit}>
      <Label htmlFor="attachment-file">Attach a file</Label>
      <Input
        id="attachment-file"
        name="file"
        type="file"
        required
        className="h-auto py-1.5 file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-2 file:py-1 file:text-xs file:font-medium"
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          <Upload />
          {pending ? "Uploading…" : "Upload"}
        </Button>
      </div>
    </form>
  );
}

function AttachmentRow({ file, slug }: { file: AttachmentView; slug: string }) {
  const [error, setError] = useState("");
  const open = async (): Promise<void> => {
    setError("");
    try {
      const result = (await callRoute(
        "desk.DeskAttachmentController.getSignedUrl",
        { query: { id: file.id, workspace: slug } }
      )) as { url?: unknown };
      if (typeof result.url === "string") window.open(result.url, "_blank");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  return (
    <li className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <Paperclip className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{file.name}</p>
        <p className="text-xs text-muted-foreground">
          {file.mime} · {formatBytes(file.size)}
        </p>
        {error === "" ? null : (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>
      <Button type="button" size="sm" variant="outline" onClick={open}>
        Open
      </Button>
    </li>
  );
}

function Property({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof UserRound;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <dt className="flex items-center gap-2 text-muted-foreground">
        <Icon className="size-3.5" />
        {label}
      </dt>
      <dd className="min-w-0 truncate text-right font-medium">{children}</dd>
    </div>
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
    const ticket = await ticketService.byId(workspace.id, id);
    if (ticket === null) notFound();
    const [comments, attachments] = await Promise.all([
      ticketService.comments(workspace.id, ticket.id),
      attachment.list(workspace.id, ticket.id),
    ]);
    return { workspace, ticket, comments, attachments };
  },
  render: ({ workspace, ticket, comments, attachments }) => (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          to={`/w/${workspace.slug}/tickets`}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Back to tickets
        </Link>
        <PageHeader
          title={ticket.subject}
          meta={
            <>
              <StatusBadge status={ticket.status} />
              <PriorityBadge priority={ticket.priority} />
            </>
          }
          description={
            <>
              Opened by {shortId(ticket.requesterId)} ·{" "}
              {formatDateTime(ticket.createdAt)}
            </>
          }
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Description</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm whitespace-pre-wrap">{ticket.body}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Conversation</CardTitle>
              <CardDescription>
                {comments.length === 0
                  ? "No replies yet."
                  : comments.length === 1
                    ? "1 reply"
                    : `${comments.length} replies`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {comments.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Start the conversation with a reply below.
                </p>
              ) : (
                <ul className="divide-y">
                  {comments.map((comment) => (
                    <li
                      key={comment.id}
                      className="flex gap-3 py-4 first:pt-0 last:pb-0"
                    >
                      <Avatar className="mt-0.5">
                        <AvatarFallback>
                          {initials(comment.userId)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">
                            {shortId(comment.userId)}
                          </span>
                          <span>·</span>
                          <time dateTime={comment.createdAt}>
                            {formatDateTime(comment.createdAt)}
                          </time>
                        </div>
                        <p className="text-sm whitespace-pre-wrap">
                          {comment.body}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <Separator />
              <CommentForm ticketId={ticket.id} slug={workspace.slug} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Attachments</CardTitle>
              <CardDescription>Files uploaded on this ticket.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {attachments.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nothing attached yet.
                </p>
              ) : (
                <ul className="divide-y">
                  {attachments.map((file) => (
                    <AttachmentRow
                      key={file.id}
                      file={file}
                      slug={workspace.slug}
                    />
                  ))}
                </ul>
              )}
              <Separator />
              <AttachmentForm ticketId={ticket.id} slug={workspace.slug} />
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-0">
          <Card>
            <CardHeader>
              <CardTitle>Properties</CardTitle>
              <CardDescription>Ticket metadata and status.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <StatusForm
                id={ticket.id}
                slug={workspace.slug}
                status={ticket.status}
              />
              <Separator />
              <dl className="grid gap-3">
                <Property icon={UserRound} label="Requester">
                  {shortId(ticket.requesterId)}
                </Property>
                <Property icon={UserCheck} label="Assignee">
                  {ticket.assigneeId === null
                    ? "Unassigned"
                    : shortId(ticket.assigneeId)}
                </Property>
                <Property icon={CalendarDays} label="Created">
                  {formatDateTime(ticket.createdAt)}
                </Property>
                <Property icon={Hash} label="Ticket">
                  {shortId(ticket.id, 10)}
                </Property>
              </dl>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  ),
});
