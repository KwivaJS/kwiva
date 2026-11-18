// File templates for `kwiva make:*` — minimal, valid, factory-shaped.

import type { MakeKind } from "./registry";

export interface TemplateContext {
  /** Const name including its catalog suffix (`PostsController`). */
  readonly className: string;
  /** File stem, kebab-case (`posts-controller`, dated for migrations). */
  readonly fileBase: string;
  /** Input name as kebab-case without the construct suffix (`posts`). */
  readonly base: string;
  readonly snake: string;
  /** `YYYYMMDDHHMMSS` (migrations only). */
  readonly stamp: string;
}

type Render = (ctx: TemplateContext) => string;

const TEMPLATES: Record<MakeKind, Render> = {
  config: ({ fileBase }) =>
    `import { defineConfig } from "@kwiva/core";\n\nexport default defineConfig({\n  // ${fileBase} section\n});\n`,

  service: ({ className }) =>
    `import { defineService } from "@kwiva/core";\n\nexport const ${className} = defineService(() => ({\n  // methods\n}));\n`,

  model: ({ className }) =>
    `import { defineModel } from "@kwiva/data";\n\nexport const ${className} = defineModel((f) => ({\n  id: f.id(),\n}));\n`,

  controller: ({ className, base }) =>
    `import { defineController } from "@kwiva/http";\n\nexport const ${className} = defineController({\n  prefix: "/${base}",\n  routes: (api) => {\n    api.get("/", () => ({ ok: true }));\n  },\n});\n`,

  middleware: ({ className }) =>
    `import { defineMiddleware } from "@kwiva/http";\n\nexport const ${className} = defineMiddleware(async (ctx, next) => next(ctx));\n`,

  contract: ({ className }) =>
    `import { defineContract } from "@kwiva/http";\n\nexport const ${className} = defineContract({});\n`,

  policy: ({ className }) =>
    `import { definePolicy } from "@kwiva/auth";\n\nexport const ${className} = definePolicy({\n  view: () => true,\n});\n`,

  gate: ({ className }) =>
    `import { defineGate } from "@kwiva/auth";\n\nexport const ${className} = defineGate((user) => user != null);\n`,

  job: ({ className }) =>
    `import { defineJob } from "@kwiva/jobs";\n\nexport const ${className} = defineJob({\n  handler: async () => {\n    // work\n  },\n});\n`,

  task: ({ className }) =>
    `import { defineTask } from "@kwiva/jobs";\n\nexport const ${className} = defineTask({\n  description: "${className} task",\n  handler: async ({ logger }) => {\n    void logger;\n  },\n});\n`,

  event: ({ className }) =>
    `import { defineEvent } from "@kwiva/events";\n\nexport const ${className} = defineEvent();\n`,

  listener: ({ className, base }) =>
    `import { defineListener } from "@kwiva/events";\nimport { ${className.replace(/Listener$/, "Event")} } from "./${base}-event";\n\nexport const ${className} = defineListener({\n  on: ${className.replace(/Listener$/, "Event")},\n  handle: async (data) => {\n    void data;\n  },\n});\n`,

  mail: ({ className }) =>
    `import { defineMail } from "@kwiva/mail";\n\nexport const ${className} = defineMail({\n  to: (user: { email: string }) => user.email,\n  from: "no-reply@example.com",\n  subject: () => "${className}",\n  render: () => "",\n});\n`,

  factory: ({ className, base }) =>
    `import { defineFactory } from "@kwiva/data";\nimport { ${className.replace(/Factory$/, "")} } from "../models/${base}";\n\nexport const ${className} = defineFactory(${className.replace(/Factory$/, "")}, (f) => ({\n  id: f.uuid(),\n}));\n`,

  migration: ({ className, snake, stamp }) =>
    `import { defineMigration } from "@kwiva/data";\n\nexport const ${className} = defineMigration("${stamp}_${snake}", (db) => {\n  db.createTable("${snake}", (t) => {\n    t.id();\n    t.timestamps();\n  });\n});\n`,

  seeder: ({ className }) =>
    `import { defineSeeder } from "@kwiva/data";\n\nexport const ${className} = defineSeeder(async ({ db }) => {\n  void db;\n});\n`,

  page: ({ className }) =>
    `import { definePage } from "@kwiva/ui";\n\nexport const ${className} = definePage({\n  render: () => <main>${className.replace(/Page$/, "")}</main>,\n});\n`,

  "mcp-tool": ({ className, base }) =>
    `import { defineMcpTool } from "@kwiva/mcp";\n\nexport const ${className} = defineMcpTool({\n  description: "${className} tool",\n  input: { ${base}: { type: "string" } },\n  ability: "${base}.read",\n  handler: async ({ input }) => ({ data: input }),\n});\n`,

  command: ({ className, base }) =>
    `import { defineCommand } from "@kwiva/cli";\n\nexport const ${className} = defineCommand({\n  name: "${base}",\n  description: "${className} command",\n  options: {},\n  handler: async (options) => {\n    void options;\n  },\n});\n`,
};

/** Render the file body for one construct. */
export function renderTemplate(kind: MakeKind, ctx: TemplateContext): string {
  return TEMPLATES[kind](ctx);
}
