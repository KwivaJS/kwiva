import { defineFactory } from "@kwivajs/data";

import { Workspace } from "#/modules/workspace/models/workspace";

/** Deterministic workspaces for tests and the demo seeder. */
export const WorkspaceFactory = defineFactory(Workspace, (f) => ({
  slug: f.sequence((n) => `workspace-${n}`),
  name: f.sequence((n) => `Workspace ${n}`),
  settings: { plan: "pro" },
}));
