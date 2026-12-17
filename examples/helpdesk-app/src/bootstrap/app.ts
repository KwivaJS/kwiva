import { defineApp } from "@kwivajs/core";
import {
  auditModel,
  createModelAuditStore,
  initAudit,
  resetAudit,
  validateAuditConfig,
} from "@kwivajs/audit";
import {
  installPgBossQueue,
  type PgBossQueueOptions,
} from "@kwivajs/jobs-pg-boss";

import {
  EnsureAuthenticatedMiddleware,
  LoadSessionMiddleware,
  ResolveWorkspaceMiddleware,
} from "#/app/auth";
import { bindAppContext, unbindAppContext } from "#/app/context";
import { migrations } from "#/database/migrations";
import { helpdeskMcpTools } from "#/modules/desk/mcp/tools";

// Default folders are discovered by the kernel: models, services, policies,
// jobs, events, tasks, commands, controllers, middleware and pages.
// Page middleware and MCP scope resolution are ordinary config sections
// (`src/config/pages.ts`, `src/config/mcp.ts`); this file is composition only.

export const app = defineApp({
  name: "helpdesk-app",
  state: { appName: "Help Desk" },
  database: { migrations },
  jobs: {
    // pg-boss is the preferred queue; with PGLite its native in-process
    // adapter shares the app's embedded PostgreSQL.
    install: (database) => installPgBossQueue(database as PgBossQueueOptions),
  },
  events: {
    context: (context) => {
      bindAppContext(context);
      // The app owns the audit runtime: the config section decides whether it
      // records, and Panel's explorer reads the same audit_events table.
      const section = context.config["audit"];
      if (section !== undefined) {
        initAudit({
          store: createModelAuditStore(auditModel()),
          config: validateAuditConfig(section),
        });
      }
      return () => {
        unbindAppContext();
        resetAudit();
      };
    },
  },
  mcp: {
    tools: helpdeskMcpTools,
    middleware: [
      LoadSessionMiddleware,
      EnsureAuthenticatedMiddleware,
      ResolveWorkspaceMiddleware,
    ],
  },
});
