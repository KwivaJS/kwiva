import { defineModule } from "@kwivajs/core";

// WorkspaceModule — tenant roots, memberships, the profile directory and the
// workspace settings surface. Units are namespaced `workspace.*`.
export const WorkspaceModule = defineModule({
  state: { workspaceFeature: "tenancy" },
});
