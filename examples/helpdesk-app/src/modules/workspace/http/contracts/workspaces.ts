import { defineContract, v } from "@kwivajs/http";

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

const CreateWorkspaceBody = v.object({
  name: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
  slug: v.pipe(
    v.string(),
    v.minLength(2),
    v.maxLength(60),
    v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  ),
});

export const UpdateDeskWorkspace = defineContract({
  request: { params: WorkspaceParams, body: UpdateWorkspaceBody },
  response: { schema: WorkspaceViewSchema },
});

export const CreateDeskWorkspace = defineContract({
  request: { body: CreateWorkspaceBody },
  response: { schema: WorkspaceViewSchema, status: 201 },
});
