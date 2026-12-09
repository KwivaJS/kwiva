// Raw generator stubs. Placeholders are `{{token}}` so the same source can be
// rendered from built-ins or from an app override in `stubs/<kind>.stub`.

import type { MakeKind } from "./registry";

export const STUB_SOURCES: Record<MakeKind, string> = {
  config: `import { defineConfig } from "@kwiva/core";

export default defineConfig({
  // {{fileBase}} section
});
`,
  service: `import { defineService } from "@kwiva/core";

export const {{className}} = defineService(() => ({
  // methods
}));
`,
  model: `import { defineModel } from "@kwiva/data";

export const {{className}} = defineModel((f) => ({
  id: f.id(),
}));
`,
  controller: `import { defineController } from "@kwiva/http";

export const {{className}} = defineController({
  prefix: "/{{base}}",
  routes: (api) => {
    api.get("/", () => ({ ok: true }));
  },
});
`,
  middleware: `import { defineMiddleware } from "@kwiva/http";

export const {{className}} = defineMiddleware(async (ctx, next) => next(ctx));
`,
  contract: `import { defineContract } from "@kwiva/http";

export const {{className}} = defineContract({});
`,
  policy: `import { definePolicy } from "@kwiva/auth";

export const {{className}} = definePolicy(
  {
    view: () => true,
  },
  // Optional BA resource/action mapping for the authorization bridge.
  { ba: { resource: "{{base}}", actions: ["view"] } }
);
`,
  gate: `import { defineGate } from "@kwiva/auth";

export const {{className}} = defineGate((user) => user != null);
`,
  job: `import { defineJob } from "@kwiva/jobs";

export const {{className}} = defineJob({
  handler: async () => {
    // work
  },
});
`,
  task: `import { defineTask } from "@kwiva/jobs";

export const {{className}} = defineTask({
  description: "{{className}} task",
  handler: async ({ logger }) => {
    void logger;
  },
});
`,
  workflow: `import { defineWorkflow } from "@kwiva/workflows";

export const {{className}} = defineWorkflow(
  { name: "{{base}}" },
  async ({ input, step }) => {
    return await step.run({ name: "work" }, () => input);
  }
);
`,
  event: `import { defineEvent } from "@kwiva/events";

export const {{className}} = defineEvent();
`,
  listener: `import { defineListener } from "@kwiva/events";
import { {{eventName}} } from "./{{base}}-event";

export const {{className}} = defineListener({
  on: {{eventName}},
  handle: async (data) => {
    void data;
  },
});
`,
  mail: `import { defineMail } from "@kwiva/mail";

export const {{className}} = defineMail({
  to: (user: { email: string }) => user.email,
  from: "no-reply@example.com",
  subject: () => "{{className}}",
  render: () => "",
});
`,
  factory: `import { defineFactory } from "@kwiva/data";
import { {{modelName}} } from "../models/{{base}}";

export const {{className}} = defineFactory({{modelName}}, (f) => ({
  id: f.uuid(),
}));
`,
  migration: `import { defineMigration } from "@kwiva/data";

export const {{className}} = defineMigration("{{stamp}}_{{snake}}", (db) => {
  db.createTable("{{snake}}", (t) => {
    t.id();
    t.timestamps();
  });
});
`,
  seeder: `import { defineSeeder } from "@kwiva/data";

export const {{className}} = defineSeeder(async ({ db }) => {
  void db;
});
`,
  page: `import { definePage } from "@kwiva/ui";

export const {{className}} = definePage({
  render: () => <main>{{plainName}}</main>,
});
`,
  "mcp-tool": `import { defineMcpTool } from "@kwiva/mcp";

export const {{className}} = defineMcpTool({
  description: "{{className}} tool",
  input: { {{base}}: { type: "string" } },
  ability: "{{base}}.read",
  handler: async ({ input }) => ({ data: input }),
});
`,
  command: `import { defineCommand } from "@kwiva/cli";

export const {{className}} = defineCommand({
  signature: "{{base}}",
  description: "{{className}} command",
  handle: async (ctx) => {
    void ctx;
  },
});
`,
};
