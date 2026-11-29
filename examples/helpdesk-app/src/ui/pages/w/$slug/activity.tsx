import { definePage } from "@kwiva/ui";

import { pageHead } from "../../../layouts/root";
import { requireWorkspace, workspacePath } from "../../../lib/workspace";
import type { ActivityView, WorkspaceView } from "../../../../app/contracts";

type ActivityPageProps = {
  workspace: WorkspaceView;
  activity: ActivityView[];
};

// ActivityPage — `/w/:slug/activity`. Feed entries arrive as wire objects.
export const ActivityPage = definePage<ActivityPageProps>({
  head: ({ workspace }) =>
    pageHead({
      title: `Activity — ${workspace.name}`,
      path: workspacePath(workspace.slug, "activity"),
      robots: "noindex",
    }),
  load: async (ctx) => {
    const { api, workspace } = await requireWorkspace(ctx);
    return {
      workspace,
      activity: await api.ActivityService.list(workspace.id, 50),
    };
  },
  render: ({ workspace, activity }) => (
    <section className="activity">
      <h2>Activity in {workspace.name}</h2>
      <ul className="activity__feed">
        {activity.map((entry) => (
          <li key={entry.id}>
            <span className="activity__actor">{entry.actorId}</span>{" "}
            <span className="activity__action">{entry.action}</span>{" "}
            <span className="activity__subject">
              {entry.subjectType} {entry.subjectId}
            </span>{" "}
            <time dateTime={entry.createdAt}>{entry.createdAt}</time>
          </li>
        ))}
      </ul>
      {activity.length === 0 ? <p>Nothing has happened yet.</p> : null}
    </section>
  ),
});
