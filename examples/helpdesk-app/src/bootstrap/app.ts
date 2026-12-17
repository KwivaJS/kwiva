import {
  currentAuth,
  currentContext,
  defineApp,
  maybeLoadService,
} from "@kwivajs/core";
import {
  auditModel,
  createModelAuditStore,
  initAudit,
  resetAudit,
  validateAuditConfig,
} from "@kwivajs/audit";
import { localeMiddleware } from "@kwivajs/i18n";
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
import { installMailTransport } from "#/bootstrap/mail";
import { migrations } from "#/database/migrations";
import { helpdeskMcpTools } from "#/modules/desk/mcp/tools";
import { WorkspaceService } from "#/modules/workspace/services/workspace-service";

// Transport adapters install at process start; config only names the driver.
installMailTransport();

// Default folders are discovered by the kernel: models, services, policies,
// jobs, events, tasks, commands, controllers, middleware and pages.
// Everything a second bootstrap file used to wire lives here as declarations:
// the shared boot seam applies them for `kwiva dev`, `kwiva serve` and tests.

function pageMiddleware(pattern: string): object[] {
  // Page modules stay isomorphic; auth middleware is attached at boot.
  const locale = localeMiddleware();
  if (pattern === "/login" || pattern === "/register") return [locale];
  return pattern === "/"
    ? [locale, LoadSessionMiddleware]
    : [locale, LoadSessionMiddleware, EnsureAuthenticatedMiddleware];
}

/** Resolve the MCP caller and workspace tenant from the request. */
async function resolveMcpScope(
  request?: Request
): Promise<{ user: unknown; tenantId?: string }> {
  const user = currentAuth()?.user ?? null;
  const context = currentContext();
  if (user === null || request === undefined || context === undefined) {
    return { user, tenantId: undefined };
  }
  const url = new URL(request.url);
  const slug =
    request.headers.get("x-workspace") ??
    url.searchParams.get("workspace") ??
    undefined;
  if (slug === undefined) return { user, tenantId: undefined };
  const workspaces = maybeLoadService(WorkspaceService, context);
  if (workspaces === undefined) return { user, tenantId: undefined };
  const resolved = await workspaces.resolveForUser(user.id, slug);
  return { user, tenantId: resolved?.workspace.id };
}

export const app = defineApp({
  name: "helpdesk-app",
  state: { appName: "Help Desk" },
  pageMiddleware,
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
    resolveScope: resolveMcpScope,
    middleware: [
      LoadSessionMiddleware,
      EnsureAuthenticatedMiddleware,
      ResolveWorkspaceMiddleware,
    ],
  },
});
