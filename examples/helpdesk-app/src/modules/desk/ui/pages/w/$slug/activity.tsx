import { definePage } from "@kwivajs/ui";
import {
  Activity,
  Flag,
  MessageSquare,
  Paperclip,
  PlusCircle,
  RefreshCw,
  UserRoundCheck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { ActivityView, WorkspaceView } from "#/app/contracts";
import { EmptyState } from "#/ui/components/empty-state";
import { PageHeader } from "#/ui/components/page-header";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/ui/components/ui";
import { formatDateTime, humanizeAction, shortId } from "#/ui/lib/format";
import { pageHead } from "#/ui/lib/head";
import { requireWorkspace, workspacePath } from "#/ui/lib/workspace";

type ActivityPageProps = {
  workspace: WorkspaceView;
  activity: ActivityView[];
};

function iconFor(action: string): LucideIcon {
  const value = action.toLowerCase();
  if (value.includes("comment")) return MessageSquare;
  if (value.includes("status")) return RefreshCw;
  if (value.includes("assign")) return UserRoundCheck;
  if (value.includes("attach")) return Paperclip;
  if (value.includes("priorit")) return Flag;
  if (value.includes("creat")) return PlusCircle;
  return Activity;
}

// ActivityPage — `/w/:slug/activity`. Feed entries arrive as wire objects.
export const ActivityPage = definePage<ActivityPageProps>({
  head: ({ workspace }) =>
    pageHead({
      title: `Activity — ${workspace.name}`,
      path: workspacePath(workspace.slug, "activity"),
      robots: "noindex",
    }),
  load: async (ctx) => {
    const { activity, workspace } = await requireWorkspace(ctx);
    return {
      workspace,
      activity: await activity.list(workspace.id, 50),
    };
  },
  render: ({ workspace, activity }) => (
    <div className="space-y-6">
      <PageHeader
        title="Activity"
        description={`Every recorded action in ${workspace.name}, newest first.`}
      />

      <Card>
        <CardHeader>
          <CardTitle>Timeline</CardTitle>
          <CardDescription>
            {activity.length === 0
              ? "Nothing has happened yet."
              : `The last ${activity.length} events.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {activity.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="No activity yet"
              description="Create a ticket or leave a comment and it will show up here."
            />
          ) : (
            <ol className="relative space-y-6 before:absolute before:inset-y-1 before:left-4 before:w-px before:bg-border">
              {activity.map((entry) => {
                const Icon = iconFor(entry.action);
                return (
                  <li key={entry.id} className="relative flex gap-4">
                    <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border bg-background text-muted-foreground">
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <p className="text-sm">
                        <span className="font-medium">
                          {shortId(entry.actorId)}
                        </span>{" "}
                        <span className="text-muted-foreground">
                          {humanizeAction(entry.action)}
                        </span>
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <Badge variant="outline" className="capitalize">
                          {entry.subjectType}
                        </Badge>
                        <span className="font-mono">
                          #{shortId(entry.subjectId)}
                        </span>
                        <time dateTime={entry.createdAt}>
                          {formatDateTime(entry.createdAt)}
                        </time>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  ),
});
