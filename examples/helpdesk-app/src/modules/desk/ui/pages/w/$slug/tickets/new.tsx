import { useForm } from "@kwivajs/client";
import type { UseFormResult } from "@kwivajs/client";
import { definePage } from "@kwivajs/ui";
import { Lightbulb, Plus } from "lucide-react";
import type { FormEvent } from "react";

import type { TicketPriority, WorkspaceView } from "#/app/contracts";
import { PageHeader } from "#/ui/components/page-header";
import { PriorityBadge } from "#/ui/components/priority-badge";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Textarea,
} from "#/ui/components/ui";
import { pageHead } from "#/ui/lib/head";
import { requireWorkspace, workspacePath } from "#/ui/lib/workspace";

const PRIORITIES: readonly TicketPriority[] = [
  "low",
  "normal",
  "high",
  "urgent",
];

type NewTicketProps = {
  workspace: WorkspaceView;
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
      <div className="grid gap-2">
        <Label htmlFor="ticket-subject">Subject</Label>
        <Input
          id="ticket-subject"
          name="subject"
          placeholder="Short summary of the request"
          value={form.data.subject}
          onChange={(event) => form.setData("subject", event.target.value)}
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="ticket-body">Description</Label>
        <Textarea
          id="ticket-body"
          name="body"
          placeholder="What happened, what was expected, and anything already tried…"
          className="min-h-36"
          value={form.data.body}
          onChange={(event) => form.setData("body", event.target.value)}
          required
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="ticket-priority">Priority</Label>
          <Select
            id="ticket-priority"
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
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ticket-tags">Tags</Label>
          <Input
            id="ticket-tags"
            name="tags"
            placeholder="billing, onboarding"
            value={form.data.tags}
            onChange={(event) => form.setData("tags", event.target.value)}
          />
        </div>
      </div>
    </>
  );
}

function CreateTicketForm({ slug }: { slug: string }) {
  const form = useForm<TicketDraft>(
    { subject: "", body: "", priority: "normal", tags: "" },
    {
      transform: (data) => ({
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
    const result = await form.post("desk.DeskTicketController.addTickets", {
      query: { workspace: slug },
    });
    if (result === undefined) return;
    const id = (result as { id?: unknown }).id;
    window.location.assign(
      typeof id === "string" ? `/w/${slug}/tickets/${id}` : `/w/${slug}/tickets`
    );
  };
  const message = form.errors.subject?.[0] ?? form.errors.body?.[0] ?? "";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ticket details</CardTitle>
        <CardDescription>
          Only the subject and description are required.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4" onSubmit={submit}>
          <TicketDraftFields form={form} />
          <p className="text-xs text-muted-foreground">
            Tags are comma separated; they are trimmed and empty entries are
            dropped.
          </p>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-destructive" role="alert">
              {message}
            </p>
            <Button type="submit" disabled={form.processing}>
              <Plus />
              {form.processing ? "Creating…" : "Create ticket"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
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
    const { workspace } = await requireWorkspace(ctx);
    return { workspace };
  },
  render: ({ workspace }) => (
    <div className="space-y-6">
      <PageHeader
        title="New ticket"
        description={`Opening a ticket in ${workspace.name}.`}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <CreateTicketForm slug={workspace.slug} />
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lightbulb className="size-4" />
              Triage tips
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <p>
              A good subject names the problem in one line, e.g. “Invoice PDF
              fails to download”.
            </p>
            <div className="space-y-2">
              <p className="font-medium text-foreground">Priority guide</p>
              {(["urgent", "high", "normal", "low"] as const).map(
                (priority) => (
                  <div key={priority} className="flex items-center gap-2">
                    <PriorityBadge priority={priority} />
                    <span className="text-xs">
                      {priority === "urgent"
                        ? "Outage or blocked work"
                        : priority === "high"
                          ? "Major impact, no workaround"
                          : priority === "normal"
                            ? "Standard request"
                            : "Nice to have"}
                    </span>
                  </div>
                )
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  ),
});
