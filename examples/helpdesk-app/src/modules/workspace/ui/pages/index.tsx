import { useForm } from "@kwivajs/client";
import { definePage, Link } from "@kwivajs/ui";
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  Building2,
  CircleCheck,
  Clock,
  Inbox,
  Plus,
  Ticket,
} from "lucide-react";
import type { SubmitEvent } from "react";

import { StatCard } from "#/ui/components/stat-card";
import { EmptyState } from "#/ui/components/empty-state";
import { pageHead } from "#/ui/lib/head";
import {
  Button,
  buttonVariants,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from "#/ui/components/ui";
import type { DeskSummary, WorkspaceView } from "#/ui/lib/services";
import { userIdOf, workspaceService, ticketService } from "#/ui/lib/services";
import { cn } from "#/ui/lib/utils";

type IndexProps = {
  authed: boolean;
  workspaces: WorkspaceView[];
  activeWorkspace: WorkspaceView | null;
  summary: DeskSummary | null;
};

function CreateWorkspaceForm() {
  const form = useForm({ name: "", slug: "" });
  const submit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const result = (await form.post(
      "workspace.DeskWorkspaceController.addWorkspaces"
    )) as { slug?: unknown } | undefined;
    if (result === undefined) return;
    const slug = typeof result.slug === "string" ? result.slug : form.data.slug;
    window.location.assign(`/w/${slug}`);
  };
  const error =
    form.errors.slug?.[0] ??
    form.errors.name?.[0] ??
    form.errors.workspace?.[0];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Plus className="size-4" />
          Create a workspace
        </CardTitle>
        <CardDescription>
          Workspaces keep tickets, members and activity isolated.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4" onSubmit={submit}>
          <div className="grid gap-2">
            <Label htmlFor="workspace-name">Name</Label>
            <Input
              id="workspace-name"
              name="name"
              placeholder="Acme Support"
              value={form.data.name}
              onChange={(event) => form.setData("name", event.target.value)}
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="workspace-slug">Slug</Label>
            <Input
              id="workspace-slug"
              name="slug"
              pattern="[a-z0-9-]+"
              placeholder="acme-support"
              value={form.data.slug}
              onChange={(event) =>
                form.setData("slug", event.target.value.toLowerCase())
              }
              required
            />
            <p className="text-xs text-muted-foreground">
              Lowercase letters, numbers and dashes. Used in the URL.
            </p>
          </div>
          <Button type="submit" disabled={form.processing} className="w-full">
            {form.processing ? "Creating…" : "Create workspace"}
          </Button>
          {error === undefined ? null : (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

function WorkspaceSummary({
  workspace,
  summary,
}: {
  workspace: WorkspaceView;
  summary: DeskSummary;
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between">
        <div className="space-y-1">
          <CardTitle className="text-base">{workspace.name}</CardTitle>
          <CardDescription>
            Live counts from the desk summary service.
          </CardDescription>
        </div>
        <Link
          to={`/w/${workspace.slug}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Open
          <ArrowUpRight />
        </Link>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard label="Total" value={summary.total} icon={Ticket} />
          <StatCard
            label="Open"
            value={summary.open}
            hint="Awaiting a reply"
            icon={Inbox}
            tone="blue"
          />
          <StatCard
            label="Pending"
            value={summary.pending}
            hint="Waiting on requester"
            icon={Clock}
            tone="amber"
          />
          <StatCard
            label="Resolved"
            value={summary.resolved}
            hint="Closed out"
            icon={CircleCheck}
            tone="emerald"
          />
          <StatCard label="Closed" value={summary.closed} icon={Archive} />
          <StatCard
            label="Urgent"
            value={summary.byPriority.urgent}
            hint="Needs attention now"
            icon={AlertTriangle}
            tone="red"
          />
        </div>
      </CardContent>
    </Card>
  );
}

// IndexPage — `/` (derived from `index.tsx`, ADR-0014). Lists the signed-in
// user's workspaces and lets them create the first one.
export const IndexPage = definePage<IndexProps>({
  head: ({ authed }) =>
    pageHead({
      title: authed ? "Your help desk" : "Help desk",
      path: "/",
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "Organization",
        name: "Help Desk",
        url: "https://helpdesk.example.com",
      },
    }),
  load: async (ctx) => {
    const user = userIdOf(ctx);
    if (user === null) {
      return {
        authed: false,
        workspaces: [],
        activeWorkspace: null,
        summary: null,
      };
    }
    const workspaces = workspaceService(ctx);
    const rows =
      workspaces === undefined ? [] : await workspaces.listForUser(user);
    const active = rows[0] ?? null;
    const tickets = ticketService(ctx);
    const summary =
      active === null || tickets === undefined
        ? null
        : await tickets.summary(active.id);
    return {
      authed: true,
      workspaces: rows,
      activeWorkspace: active,
      summary,
    };
  },
  render: ({ authed, workspaces, activeWorkspace, summary }) => (
    <div className="space-y-8">
      <section className="rounded-2xl border bg-gradient-to-br from-muted/60 via-background to-background p-6 md:p-10">
        <span className="inline-flex items-center rounded-md border bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground">
          Kwiva reference app
        </span>
        <h1 className="mt-4 max-w-2xl text-3xl font-semibold tracking-tight md:text-4xl">
          A help desk that renders on the server and navigates like an app.
        </h1>
        <p className="mt-3 max-w-2xl text-sm text-muted-foreground md:text-base">
          Tickets, workspaces and team activity with SSR pages, soft navigation
          and the typed client.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          {authed ? (
            activeWorkspace === null ? (
              <p className="text-sm text-muted-foreground">
                Create your first workspace below to get started.
              </p>
            ) : (
              <Link
                to={`/w/${activeWorkspace.slug}`}
                className={buttonVariants()}
              >
                Open {activeWorkspace.name}
                <ArrowUpRight />
              </Link>
            )
          ) : (
            <>
              <Link to="/login" className={buttonVariants()}>
                Sign in
              </Link>
              <Link
                to="/register"
                className={buttonVariants({ variant: "outline" })}
              >
                Create account
              </Link>
            </>
          )}
        </div>
      </section>

      {authed ? (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
          <div className="space-y-6">
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Your workspaces</h2>
                <span className="text-sm text-muted-foreground">
                  {workspaces.length}
                </span>
              </div>
              {workspaces.length === 0 ? (
                <EmptyState
                  icon={Building2}
                  title="No workspaces yet"
                  description="Create your first workspace to start triaging tickets."
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {workspaces.map((workspace) => (
                    <Link
                      key={workspace.id}
                      to={`/w/${workspace.slug}`}
                      className={cn(
                        "group flex items-center gap-3 rounded-xl border bg-card p-4 transition-colors",
                        "hover:border-foreground/20 hover:bg-muted/30"
                      )}
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                        <Building2 className="size-5 text-muted-foreground" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {workspace.name}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          /w/{workspace.slug}
                        </span>
                      </span>
                      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {summary === null || activeWorkspace === null ? null : (
              <WorkspaceSummary workspace={activeWorkspace} summary={summary} />
            )}
          </div>

          <aside>
            <CreateWorkspaceForm />
          </aside>
        </div>
      ) : null}
    </div>
  ),
});
