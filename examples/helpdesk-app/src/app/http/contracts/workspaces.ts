import { defineContract, v } from "@kwiva/http";

export const WorkspaceViewSchema = v.object({
  id: v.string(),
  slug: v.string(),
  name: v.string(),
  settings: v.record(v.string(), v.unknown()),
});

const WorkspaceParams = v.object({ slug: v.string() });

const UpdateWorkspaceBody = v.object({
  name: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
});

export const UpdateDeskWorkspace = defineContract({
  request: { params: WorkspaceParams, body: UpdateWorkspaceBody },
  response: { schema: WorkspaceViewSchema },
});
