// Raw generator stubs. Placeholders are `{{token}}` so the same source can be
// rendered from built-ins or from an app override in `stubs/<kind>.stub`.

import type { MakeKind } from "./registry";

export const STUB_SOURCES: Record<MakeKind, string> = {
  config: `import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  // {{fileBase}} section
});
`,
  service: `import { defineService } from "@kwivajs/core";

export const {{className}} = defineService(() => ({
  // methods
}));
`,
  model: `import { defineModel } from "@kwivajs/data";

export const {{className}} = defineModel((f) => ({
  id: f.id(),
}));
`,
  controller: `import { defineController } from "@kwivajs/http";

export const {{className}} = defineController({
  prefix: "/{{base}}",
  routes: (api) => {
    api.get("/", () => ({ ok: true }));
  },
});
`,
  middleware: `import { defineMiddleware } from "@kwivajs/http";

export const {{className}} = defineMiddleware(async (ctx, next) => next(ctx));
`,
  contract: `import { defineContract } from "@kwivajs/http";

export const {{className}} = defineContract({});
`,
  policy: `import { definePolicy } from "@kwivajs/auth";

export const {{className}} = definePolicy(
  {
    view: () => true,
  },
  // Optional BA resource/action mapping for the authorization bridge.
  { ba: { resource: "{{base}}", actions: ["view"] } }
);
`,
  gate: `import { defineGate } from "@kwivajs/auth";

export const {{className}} = defineGate((user) => user != null);
`,
  job: `import { defineJob } from "@kwivajs/jobs";

export const {{className}} = defineJob({
  handler: async () => {
    // work
  },
});
`,
  task: `import { defineTask } from "@kwivajs/jobs";

export const {{className}} = defineTask({
  description: "{{className}} task",
  handler: async ({ logger }) => {
    void logger;
  },
});
`,
  workflow: `import { defineWorkflow } from "@kwivajs/workflows";

export const {{className}} = defineWorkflow(
  { name: "{{base}}" },
  async ({ input, step }) => {
    return await step.run({ name: "work" }, () => input);
  }
);
`,
  event: `import { defineEvent } from "@kwivajs/events";

export const {{className}} = defineEvent();
`,
  listener: `import { defineListener } from "@kwivajs/events";
import { {{eventName}} } from "./{{base}}-event";

export const {{className}} = defineListener({
  on: {{eventName}},
  handle: async (data) => {
    void data;
  },
});
`,
  mail: `import { defineMail } from "@kwivajs/mail";

export const {{className}} = defineMail({
  to: (user: { email: string }) => user.email,
  from: "no-reply@example.com",
  subject: () => "{{className}}",
  render: () => "",
});
`,
  "health-check": `import { defineHealthCheck } from "@kwivajs/http";

export const {{className}} = defineHealthCheck(async () => {
  return { ok: true };
});
`,
  notification: `import { defineNotification } from "@kwivajs/notifications";

export const {{className}} = defineNotification({
  channels: ["mail"],
  mail: () => ({
    subject: "{{className}}",
    render: () => "",
  }),
});
`,
  factory: `import { defineFactory } from "@kwivajs/data";
import { {{modelName}} } from "#/app/models/{{base}}";

export const {{className}} = defineFactory({{modelName}}, (f) => ({
  id: f.uuid(),
}));
`,
  migration: `import { defineMigration } from "@kwivajs/data";

export const {{className}} = defineMigration("{{stamp}}_{{snake}}", (db) => {
  db.createTable("{{snake}}", (t) => {
    t.id();
    t.timestamps();
  });
});
`,
  seeder: `import { defineSeeder } from "@kwivajs/data";

export const {{className}} = defineSeeder(async ({ db }) => {
  void db;
});
`,
  page: `import { definePage } from "@kwivajs/ui";

export const {{className}} = definePage({
  render: () => <main>{{plainName}}</main>,
});
`,
  "mcp-tool": `import { defineMcpTool } from "@kwivajs/mcp";

export const {{className}} = defineMcpTool({
  description: "{{className}} tool",
  input: { {{base}}: { type: "string" } },
  ability: "{{base}}.read",
  handler: async ({ input }) => ({ data: input }),
});
`,
  command: `import { defineCommand } from "@kwivajs/cli";

export const {{className}} = defineCommand({
  signature: "{{base}}",
  description: "{{className}} command",
  handle: async (ctx) => {
    void ctx;
  },
});
`,
  panel: `import { definePanel } from "@kwivajs/panel";

export const {{className}} = definePanel({
  route: "/{{base}}",
  label: "{{plainName}}",
});
`,
  "panel-resource": `import { definePanelResource } from "@kwivajs/panel";

export const {{className}} = definePanelResource({
  model: "{{base}}",
  label: "{{plainName}}",
});
`,
  "panel-relation-manager": `import { definePanelRelationManager } from "@kwivajs/panel";

export const {{className}} = definePanelRelationManager({
  relationship: "{{base}}",
  label: "{{plainName}}",
});
`,
  "panel-page": `import { definePanelPage } from "@kwivajs/panel";

export const {{className}} = definePanelPage({
  component: "{{base}}",
  label: "{{plainName}}",
});
`,
  "panel-widget": `import { definePanelWidget } from "@kwivajs/panel";

export const {{className}} = definePanelWidget({
  component: "{{base}}",
  label: "{{plainName}}",
});
`,
  "panel-action": `import { definePanelAction } from "@kwivajs/panel";

export const {{className}} = definePanelAction({
  handler: async () => undefined,
  label: "{{plainName}}",
});
`,
  "panel-field": `import { definePanelField } from "@kwivajs/panel";

export const {{className}} = definePanelField({
  fieldKind: "{{base}}",
  label: "{{plainName}}",
});
`,
  "panel-filter": `import { definePanelFilter } from "@kwivajs/panel";

export const {{className}} = definePanelFilter({
  field: "{{base}}",
  label: "{{plainName}}",
});
`,
  "panel-lens": `import { definePanelLens } from "@kwivajs/panel";

export const {{className}} = definePanelLens({
  query: {},
  label: "{{plainName}}",
});
`,
  "panel-metric": `import { definePanelMetric } from "@kwivajs/panel";

export const {{className}} = definePanelMetric({
  aggregation: { type: "count", field: "id" },
  label: "{{plainName}}",
});
`,
  "panel-notification": `import { definePanelNotification } from "@kwivajs/panel";

export const {{className}} = definePanelNotification({
  channels: ["database"],
  label: "{{plainName}}",
});
`,
  "panel-tool": `import { definePanelTool } from "@kwivajs/panel";

export const {{className}} = definePanelTool({
  component: "{{base}}",
  label: "{{plainName}}",
});
`,
  "panel-view": `import { definePanelView } from "@kwivajs/panel";

export const {{className}} = definePanelView({
  view: "table",
  label: "{{plainName}}",
});
`,
  "panel-chart": `import { definePanelChart } from "@kwivajs/panel";

export const {{className}} = definePanelChart({
  metric: "{{base}}",
  type: "bar",
  label: "{{plainName}}",
});
`,
  "panel-stat": `import { definePanelStat } from "@kwivajs/panel";

export const {{className}} = definePanelStat({
  metric: "{{base}}",
  label: "{{plainName}}",
});
`,
  "panel-import": `import { definePanelImport } from "@kwivajs/panel";

export const {{className}} = definePanelImport({
  resource: "{{base}}",
  label: "{{plainName}}",
});
`,
  "panel-export": `import { definePanelExport } from "@kwivajs/panel";

export const {{className}} = definePanelExport({
  resource: "{{base}}",
  label: "{{plainName}}",
});
`,
  "panel-command": `import { definePanelCommand } from "@kwivajs/panel";

export const {{className}} = definePanelCommand({
  run: async () => undefined,
  label: "{{plainName}}",
});
`,
};
